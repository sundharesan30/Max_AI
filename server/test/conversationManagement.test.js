import test from 'node:test'
import assert from 'node:assert/strict'
import request from 'supertest'
import { configureTestEnvironment } from '../test-support/setup.js'

configureTestEnvironment()

const { createApp } = await import('../src/app.js')
const { getPrisma, setPrismaForTests } = await import('../src/config/database.js')
const { createAccessToken } = await import('../src/utils/authTokens.js')
const {
  bulkDeleteConversationsSchema,
  exportFormatQuerySchema,
} = await import('../src/validators/assistantSchemas.js')
const {
  bulkDeleteConversations,
  clearAllConversations,
  exportAllConversations,
  exportConversation,
} = await import('../src/services/assistantService.js')

const app = createApp()

test('conversation bulk delete and export validators reject invalid payloads', () => {
  assert.equal(bulkDeleteConversationsSchema.safeParse({ ids: ['conv-1', 'conv-2'] }).success, true)
  assert.equal(bulkDeleteConversationsSchema.safeParse({ ids: [] }).success, false)
  assert.equal(bulkDeleteConversationsSchema.safeParse({ ids: [''] }).success, false)
  assert.equal(exportFormatQuerySchema.safeParse({ format: 'markdown' }).success, true)
  assert.equal(exportFormatQuerySchema.safeParse({ format: 'json' }).success, true)
  assert.equal(exportFormatQuerySchema.safeParse({ format: 'xml' }).success, false)
})

test('conversation history endpoints require auth and enforce schema validation', async () => {
  for (const [method, url] of [
    ['delete', '/api/assistant/conversations'],
    ['post', '/api/assistant/conversations/bulk-delete'],
    ['get', '/api/assistant/conversations/export'],
    ['get', '/api/assistant/conversations/conv-1/export'],
  ]) {
    const res = await request(app)[method](url)
    assert.equal(res.status, 401, `${method.toUpperCase()} ${url} must require auth`)
  }

  const token = createAccessToken('user-history-1')
  const invalidBulk = await request(app)
    .post('/api/assistant/conversations/bulk-delete')
    .set('Authorization', `Bearer ${token}`)
    .send({ ids: [] })
  assert.equal(invalidBulk.status, 400)

  const invalidExport = await request(app)
    .get('/api/assistant/conversations/export?format=exe')
    .set('Authorization', `Bearer ${token}`)
    .send()
  assert.equal(invalidExport.status, 400)
})

test('clearAllConversations and bulkDeleteConversations scope to userId and preserve files and projects', async () => {
  const originalPrisma = getPrisma()
  const deleteCalls = []
  let fileOrProjectTouched = false

  setPrismaForTests({
    assistantConversation: {
      deleteMany: async (args) => {
        deleteCalls.push(args)
        return { count: args.where?.id?.in ? args.where.id.in.length : 4 }
      },
      findFirst: async ({ where }) => ({
        id: where.id,
        title: 'Trip Planning',
        projectId: 'proj-1',
        createdAt: new Date('2026-12-15T08:00:00Z'),
        updatedAt: new Date('2026-12-15T09:00:00Z'),
        actions: [],
        messages: [
          { role: 'USER', content: 'Find flights from Chennai to Delhi', createdAt: new Date('2026-12-15T08:01:00Z'), sources: [] },
          { role: 'ASSISTANT', content: 'Here are booking options.', createdAt: new Date('2026-12-15T08:01:10Z'), sources: [] },
        ],
      }),
      findMany: async ({ where }) => [{
        id: 'conv-1',
        userId: where.userId,
        title: 'Work Chat',
        projectId: null,
        createdAt: new Date('2026-12-15T08:00:00Z'),
        updatedAt: new Date('2026-12-15T09:00:00Z'),
        messages: [
          { role: 'USER', content: 'Summarize report', createdAt: new Date('2026-12-15T08:05:00Z'), sources: [] },
          { role: 'ASSISTANT', content: 'Summary ready.', createdAt: new Date('2026-12-15T08:05:05Z'), sources: [] },
        ],
      }],
    },
    uploadedDocument: {
      deleteMany: async () => { fileOrProjectTouched = true; return { count: 0 } },
    },
    project: {
      deleteMany: async () => { fileOrProjectTouched = true; return { count: 0 } },
    },
  })

  try {
    const bulkResult = await bulkDeleteConversations('user-1', ['c1', 'c2', 'c1'])
    assert.deepEqual(bulkResult, { deletedCount: 2 })
    assert.deepEqual(deleteCalls[0], { where: { id: { in: ['c1', 'c2'] }, userId: 'user-1' } })

    const clearResult = await clearAllConversations('user-1')
    assert.deepEqual(clearResult, { deletedCount: 4 })
    assert.deepEqual(deleteCalls[1], { where: { userId: 'user-1' } })
    assert.equal(fileOrProjectTouched, false)

    const mdExport = await exportConversation('user-1', 'conv-1', 'markdown')
    assert.equal(mdExport.format, 'markdown')
    assert.match(mdExport.content, /^# Trip Planning/)
    assert.match(mdExport.content, /Find flights from Chennai to Delhi/)

    const jsonAllExport = await exportAllConversations('user-1', 'json')
    assert.equal(jsonAllExport.format, 'json')
    assert.equal(jsonAllExport.count, 1)
    const parsed = JSON.parse(jsonAllExport.content)
    assert.equal(parsed.conversations[0].id, 'conv-1')
  } finally {
    setPrismaForTests(originalPrisma)
  }
})
