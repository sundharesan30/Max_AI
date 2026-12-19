import test from 'node:test'
import assert from 'node:assert/strict'
import { configureTestEnvironment } from '../test-support/setup.js'

configureTestEnvironment()
const { setPrismaForTests } = await import('../src/config/database.js')
const { createAccessToken, verifyAccessToken } = await import('../src/utils/authTokens.js')
const { getTask } = await import('../src/services/taskService.js')
const { confirmAssistantAction, deleteConversation } = await import('../src/services/assistantService.js')

test('access tokens carry only the authenticated user identity and expected claims', () => {
  const token = createAccessToken('user-123')
  const payload = verifyAccessToken(token)
  assert.equal(payload.userId, 'user-123')
  assert.equal(payload.iss, 'mymate-api')
  assert.equal(payload.aud, 'mymate-desktop')
})

test('resource lookup includes both record id and authenticated user id', async () => {
  let receivedWhere
  setPrismaForTests({ task: { async findFirst({ where }) { receivedWhere = where; return where.id === 'task-A' && where.userId === 'user-A' ? { id: 'task-A', userId: 'user-A' } : null } } })
  await assert.rejects(() => getTask('user-B', 'task-A'), (error) => error.status === 404)
  assert.deepEqual(receivedWhere, { id: 'task-A', userId: 'user-B' })
})

test('re-confirming an already confirmed assistant action is idempotent', async () => {
  let writes = 0
  const resultRecord = { entityType: 'task', entityId: 'task-1' }
  setPrismaForTests({
    async $transaction(callback) {
      return callback({
        assistantAction: {
          async findFirst({ where }) { assert.equal(where.userId, 'user-A'); return { id: 'action-1', userId: 'user-A', status: 'CONFIRMED', result: resultRecord } },
          async update() { writes += 1 }, async updateMany() { writes += 1; return { count: 0 } },
        },
      })
    },
  })
  assert.deepEqual(await confirmAssistantAction('user-A', 'action-1'), resultRecord)
  assert.equal(writes, 0)
})

test('conversation deletion is scoped to the authenticated user', async () => {
  let receivedWhere
  setPrismaForTests({
    assistantConversation: {
      async deleteMany({ where }) {
        receivedWhere = where
        return { count: where.id === 'conversation-A' && where.userId === 'user-A' ? 1 : 0 }
      },
    },
  })
  await assert.rejects(() => deleteConversation('user-B', 'conversation-A'), (error) => error.status === 404)
  assert.deepEqual(receivedWhere, { id: 'conversation-A', userId: 'user-B' })
})
