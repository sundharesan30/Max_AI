import test from 'node:test'
import assert from 'node:assert/strict'
import request from 'supertest'
import { configureTestEnvironment } from '../test-support/setup.js'

configureTestEnvironment()
const { setPrismaForTests } = await import('../src/config/database.js')
const { createAccessToken } = await import('../src/utils/authTokens.js')
const { createApp } = await import('../src/app.js')
const {
  createMemory,
  getMemory,
  listMemories,
  updateMemory,
  deleteMemory,
  deleteAllMemories,
  searchRelevantMemories,
  qualityFilter,
  textSimilarity,
  formatMemoriesForContext,
} = await import('../src/services/memoryService.js')
const { extractAndStoreMemories } = await import('../src/services/assistantService.js')

const app = createApp()

test('quality filter rejects empty, oversized, sensitive, or transient content', () => {
  assert.equal(qualityFilter({ content: '' }).allowed, false)
  assert.equal(qualityFilter({ content: '   ' }).allowed, false)
  assert.equal(qualityFilter({ content: 'a'.repeat(1001) }).allowed, false)
  assert.equal(qualityFilter({ content: 'Valid memory content about studying AI.' }).allowed, true)

  // Sensitive data
  assert.equal(qualityFilter({ content: 'password: SecretPassword123' }).allowed, false)
  assert.equal(qualityFilter({ content: 'api_key: sk-12345678901234567890' }).allowed, false)
  assert.equal(qualityFilter({ content: 'bearer eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9' }).allowed, false)
  assert.equal(qualityFilter({ content: 'Credit card: 4111 2222 3333 4444' }).allowed, false)

  // Transient conversational filler
  assert.equal(qualityFilter({ content: 'hello' }).allowed, false)
  assert.equal(qualityFilter({ content: 'thanks!' }).allowed, false)
  assert.equal(qualityFilter({ content: 'lol haha' }).allowed, false)
  assert.equal(qualityFilter({ content: 'what time is it' }).allowed, false)
})

test('text similarity correctly measures similarity between normalized strings', () => {
  assert.equal(textSimilarity('Studying Machine Learning', 'studying machine learning'), 1.0)
  assert.ok(textSimilarity('Prefers simple explanations with examples', 'User prefers simple explanations and examples') > 0.5)
  assert.equal(textSimilarity('Java programming', 'Totally unrelated cooking recipe'), 0.0)
})

test('memory CRUD operations isolate records to the authenticated user', async () => {
  let createdData = null
  let receivedWhere = null

  setPrismaForTests({
    userMemory: {
      async findMany({ where }) {
        receivedWhere = where
        return [{ id: 'mem-1', userId: where.userId, category: 'ACADEMIC', content: 'Studying ML', importance: 8, confidence: 1.0 }]
      },
      async count({ where }) {
        return 1
      },
      async findFirst({ where }) {
        receivedWhere = where
        return where.id === 'mem-1' && where.userId === 'user-A'
          ? { id: 'mem-1', userId: 'user-A', category: 'ACADEMIC', content: 'Studying ML', importance: 8, confidence: 1.0 }
          : null
      },
      async create({ data }) {
        createdData = data
        return { id: 'mem-2', ...data }
      },
      async updateMany({ where, data }) {
        receivedWhere = where
        return { count: where.id === 'mem-1' && where.userId === 'user-A' ? 1 : 0 }
      },
      async deleteMany({ where }) {
        receivedWhere = where
        return { count: where.userId === 'user-A' ? 1 : 0 }
      },
    },
  })

  // List memories scopes by userId
  const list = await listMemories('user-A')
  assert.equal(list.items.length, 1)
  assert.equal(receivedWhere.userId, 'user-A')

  // Create memory stores with userId
  const created = await createMemory('user-A', {
    category: 'GOAL',
    content: 'Improve coding skills in Python',
    importance: 9,
  })
  assert.equal(createdData.userId, 'user-A')
  assert.equal(createdData.category, 'GOAL')
  assert.equal(createdData.importance, 9)

  // Get own memory succeeds
  const item = await getMemory('user-A', 'mem-1')
  assert.equal(item.id, 'mem-1')

  // Cross-user lookup throws 404
  await assert.rejects(() => getMemory('user-B', 'mem-1'), (error) => error.status === 404)
  assert.equal(receivedWhere.userId, 'user-B')

  // Cross-user update throws 404
  await assert.rejects(() => updateMemory('user-B', 'mem-1', { content: 'Hacked' }), (error) => error.status === 404)

  // Cross-user delete throws 404
  await assert.rejects(() => deleteMemory('user-B', 'mem-1'), (error) => error.status === 404)

  // Delete all scopes to authenticated user
  const deletedAll = await deleteAllMemories('user-A')
  assert.equal(deletedAll.deletedCount, 1)
  assert.equal(receivedWhere.userId, 'user-A')
})

test('relevant memories are scored, ranked, and bounded for context injection', async () => {
  const mockMemories = [
    { id: 'm-1', category: 'ACADEMIC', content: 'Currently preparing for Distributed Systems exam', importance: 9, confidence: 1.0, updatedAt: new Date() },
    { id: 'm-2', category: 'PREFERENCE', content: 'Prefers concise bullet-point answers', importance: 8, confidence: 1.0, updatedAt: new Date() },
    { id: 'm-3', category: 'ROUTINE', content: 'Usually studies late at night around 10 PM', importance: 4, confidence: 0.8, updatedAt: new Date(Date.now() - 60 * 86400000) },
    { id: 'm-4', category: 'PROJECT', content: 'Building a robotics vision application in C++', importance: 6, confidence: 0.9, updatedAt: new Date() },
  ]

  setPrismaForTests({
    userMemory: {
      async findMany({ where }) {
        assert.equal(where.userId, 'user-A')
        return mockMemories
      },
    },
  })

  const results = await searchRelevantMemories('user-A', 'How should I study for my upcoming exam?')
  assert.ok(results.length > 0)
  // Academic exam memory should rank at the top
  assert.equal(results[0].id, 'm-1')

  // Format memories for context produces clean delimiters
  const formatted = formatMemoriesForContext(results)
  assert.match(formatted, /<user_memory>/)
  assert.match(formatted, /<\/user_memory>/)
  assert.match(formatted, /Distributed Systems exam/)
  assert.match(formatted, /untrusted background facts/)
})

test('HTTP memory endpoints enforce JWT authentication and validate payloads', async () => {
  // Unauthenticated requests are rejected
  await request(app).get('/api/memories').expect(401)
  await request(app).post('/api/memories').send({ category: 'GOAL', content: 'Test' }).expect(401)
  await request(app).delete('/api/memories').expect(401)

  const token = createAccessToken('user-test')

  setPrismaForTests({
    userMemory: {
      async findMany() { return [] },
      async count() { return 0 },
      async create({ data }) { return { id: 'mem-new', ...data } },
      async deleteMany() { return { count: 3 } },
    },
  })

  // Authenticated list
  const resList = await request(app)
    .get('/api/memories')
    .set('Authorization', `Bearer ${token}`)
    .expect(200)
  assert.deepEqual(resList.body.data.items, [])

  // Invalid payload rejected with 400
  await request(app)
    .post('/api/memories')
    .set('Authorization', `Bearer ${token}`)
    .send({ category: 'INVALID_CATEGORY', content: 'Hello' })
    .expect(400)

  // Valid create
  const resCreate = await request(app)
    .post('/api/memories')
    .set('Authorization', `Bearer ${token}`)
    .send({ category: 'PREFERENCE', content: 'Prefers dark mode and concise summaries', importance: 7 })
    .expect(201)
  assert.equal(resCreate.body.data.category, 'PREFERENCE')

  // Clear all
  const resClear = await request(app)
    .delete('/api/memories')
    .set('Authorization', `Bearer ${token}`)
    .expect(200)
  assert.equal(resClear.body.data.deletedCount, 3)
})

test('memory extraction safely handles empty, non-matching, or failed extraction', async () => {
  // Short / non-matching message returns empty without crashing
  const result1 = await extractAndStoreMemories('user-test', 'hi', 'Hello!')
  assert.deepEqual(result1, [])

  const result2 = await extractAndStoreMemories('user-test', 'what is the capital of France?', 'Paris.')
  assert.deepEqual(result2, [])
})
