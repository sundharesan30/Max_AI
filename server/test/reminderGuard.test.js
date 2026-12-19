import test from 'node:test'
import assert from 'node:assert/strict'
import { configureTestEnvironment } from '../test-support/setup.js'

configureTestEnvironment()

const { getPrisma, setPrismaForTests } = await import('../src/config/database.js')
const { createReminder } = await import('../src/services/reminderService.js')
const { confirmAssistantAction } = await import('../src/services/assistantService.js')

test('createReminder rejects duplicate active reminders within the +/- 5 minute window', async () => {
  const originalPrisma = getPrisma()
  const existingDate = new Date(Date.now() + 2 * 60 * 60_000)
  const reminders = [
    { id: 'rem-1', userId: 'user-rem-1', title: 'Call Friend', scheduledAt: existingDate, enabled: true, repeat: 'NONE' },
  ]

  setPrismaForTests({
    $transaction: async (cb) => cb({
      reminder: {
        findMany: async ({ where }) => reminders.filter((r) => {
          if (r.userId !== where.userId || !r.enabled) return false
          const ms = new Date(r.scheduledAt).getTime()
          const gte = where.scheduledAt?.gte ? new Date(where.scheduledAt.gte).getTime() : -Infinity
          const lte = where.scheduledAt?.lte ? new Date(where.scheduledAt.lte).getTime() : Infinity
          return ms >= gte && ms <= lte
        }),
        create: async ({ data }) => {
          const rec = { id: `rem-${reminders.length + 1}`, ...data }
          reminders.push(rec)
          return rec
        },
      },
      activity: {
        create: async () => ({ id: 'act-1' }),
      },
    }),
  })

  try {
    await assert.rejects(
      () => createReminder('user-rem-1', {
        title: '  call friend ',
        description: '',
        scheduledAt: new Date(existingDate.getTime() + 60_000).toISOString(),
        repeat: 'NONE',
      }),
      /matching active reminder already exists/i,
    )

    // Non-duplicate (30 min later, outside +/- 5 min window) succeeds cleanly
    const distinct = await createReminder('user-rem-1', {
      title: 'Call Friend',
      description: 'Follow up later',
      scheduledAt: new Date(existingDate.getTime() + 30 * 60_000).toISOString(),
      repeat: 'NONE',
    })
    assert.equal(distinct.title, 'Call Friend')
    assert.equal(reminders.length, 2)
  } finally {
    setPrismaForTests(originalPrisma)
  }
})

test('confirmAssistantAction for CREATE_REMINDER prevents duplicates idempotently', async () => {
  const originalPrisma = getPrisma()
  const existingDate = new Date(Date.now() + 3 * 60 * 60_000)
  const existingReminders = [
    { id: 'rem-existing', userId: 'user-rem-2', title: 'Standup Meeting', scheduledAt: existingDate, enabled: true },
  ]
  let createCalls = 0
  let savedResult = null

  setPrismaForTests({
    $transaction: async (cb) => cb({
      assistantAction: {
        findFirst: async () => ({
          id: 'action-dup-1',
          userId: 'user-rem-2',
          type: 'CREATE_REMINDER',
          status: 'PENDING',
          expiresAt: new Date(Date.now() + 600_000),
          payload: {
            title: 'Standup Meeting',
            description: '',
            scheduledAt: existingDate.toISOString(),
            repeat: 'NONE',
          },
        }),
        updateMany: async () => ({ count: 1 }),
        update: async ({ data }) => {
          savedResult = data.result
          return { id: 'action-dup-1', ...data }
        },
      },
      reminder: {
        findMany: async ({ where }) => existingReminders.filter((r) => {
          if (r.userId !== where.userId || !r.enabled) return false
          const ms = new Date(r.scheduledAt).getTime()
          return ms >= new Date(where.scheduledAt.gte).getTime() && ms <= new Date(where.scheduledAt.lte).getTime()
        }),
        create: async () => { createCalls += 1; return {} },
      },
      desktopActionAudit: {
        create: async () => ({ id: 'audit-1' }),
      },
      assistantMessage: {
        create: async () => ({ id: 'msg-1' }),
      },
      assistantConversation: {
        update: async () => ({ id: 'conv-1' }),
      },
    }),
  })

  try {
    const res = await confirmAssistantAction('user-rem-2', 'action-dup-1')
    assert.equal(createCalls, 0)
    assert.equal(res.duplicatePrevented, true)
    assert.equal(res.entityId, 'rem-existing')
    assert.equal(savedResult.entityId, 'rem-existing')
  } finally {
    setPrismaForTests(originalPrisma)
  }
})
