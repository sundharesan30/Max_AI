import test from 'node:test'
import assert from 'node:assert/strict'
import request from 'supertest'
import { configureTestEnvironment } from '../test-support/setup.js'

configureTestEnvironment()
const { setPrismaForTests } = await import('../src/config/database.js')
const { createApp } = await import('../src/app.js')
const { createAccessToken } = await import('../src/utils/authTokens.js')
const {
  classifyDetailedProviderError,
  getProviderDiagnostic,
  isRetryableProviderError,
  parseRetryAfterMs,
  resetProviderDiagnostics,
  withProviderConcurrency,
  withProviderControl,
} = await import('../src/services/aiRequestManager.js')
const {
  createCalendarActivity,
  deleteCalendarActivity,
  listCalendarActivities,
} = await import('../src/services/calendarActivityService.js')
const { enforceEnglishPracticeProposal } = await import('../src/services/englishPracticeService.js')

const app = createApp()

test('aiRequestManager retries transient 429 respecting Retry-After and stops on non-retryable auth/quota errors', async () => {
  resetProviderDiagnostics()
  assert.equal(parseRetryAfterMs({ headers: { 'retry-after': '1.5' } }), 1500)
  assert.equal(isRetryableProviderError({ status: 429 }), true)
  assert.equal(isRetryableProviderError({ status: 429, code: 'insufficient_quota' }), false)
  assert.equal(isRetryableProviderError({ status: 401 }), false)
  assert.equal(isRetryableProviderError({ status: 400 }), false)

  let attempts = 0
  const waits = []
  const okRes = await withProviderControl(
    {
      provider: 'groq',
      model: 'test-model',
      maxRetries: 1,
      wait: async (ms) => { waits.push(ms) },
    },
    async () => {
      attempts += 1
      if (attempts === 1) throw { status: 429, headers: { 'retry-after': '0.4' } }
      return 'recovered'
    },
  )
  assert.equal(okRes.value, 'recovered')
  assert.equal(attempts, 2)
  assert.equal(waits.length, 1)
  assert.ok(waits[0] >= 400)
  assert.equal(getProviderDiagnostic('groq')?.state, 'ready')

  let authAttempts = 0
  await assert.rejects(
    () => withProviderControl(
      { provider: 'openai', model: 'gpt-test', maxRetries: 2 },
      async () => {
        authAttempts += 1
        throw { status: 401, message: 'bad key' }
      },
    ),
  )
  assert.equal(authAttempts, 1)
  assert.equal(classifyDetailedProviderError({ status: 401 }, 'gpt-test', 'openai').category, 'authentication')
  assert.equal(getProviderDiagnostic('openai')?.issue, 'authentication')
})

test('aiRequestManager enforces per-provider concurrency and AbortSignal cancellation', async () => {
  let active = 0
  let maxSeen = 0
  await Promise.all([1, 2, 3, 4].map(() => withProviderConcurrency('gemini', 2, async () => {
    active += 1
    maxSeen = Math.max(maxSeen, active)
    await new Promise((resolve) => setTimeout(resolve, 15))
    active -= 1
  })))
  assert.equal(maxSeen, 2)

  const ac = new AbortController()
  ac.abort()
  await assert.rejects(
    () => withProviderControl({ provider: 'groq', signal: ac.signal }, async () => 'should not run'),
    (error) => error.name === 'AbortError',
  )
})

test('calendarActivityService enforces PostgreSQL user ownership and validation', async () => {
  let createdData = null
  setPrismaForTests({
    calendarActivity: {
      async findMany({ where }) {
        return [{ id: 'act-1', userId: where.userId, title: 'Review specs', date: '2026-12-14', time: '09:30', details: '' }]
      },
      async count() { return 1 },
      async create({ data }) {
        createdData = data
        return { id: 'act-2', ...data }
      },
      async deleteMany({ where }) {
        return { count: where.userId === 'user-A' && where.id === 'act-1' ? 1 : 0 }
      },
    },
  })

  const list = await listCalendarActivities('user-A')
  assert.equal(list.items[0].userId, 'user-A')

  const created = await createCalendarActivity('user-A', {
    title: 'Design sprint',
    date: '2026-12-15',
    time: '14:00',
    details: 'Room B',
  })
  assert.equal(created.userId, 'user-A')
  assert.equal(createdData.date, '2026-12-15')

  await assert.rejects(() => deleteCalendarActivity('user-B', 'act-1'), (err) => err.status === 404)
  await deleteCalendarActivity('user-A', 'act-1')

  const unauth = await request(app).get('/api/activities')
  assert.equal(unauth.status, 401)

  const token = createAccessToken('user-A')
  const badPayload = await request(app)
    .post('/api/activities')
    .set('Authorization', `Bearer ${token}`)
    .send({ title: 'Test', date: 'invalid-date' })
  assert.equal(badPayload.status, 400)
})

test('enforceEnglishPracticeProposal resets every mutable desktop/file/email field', () => {
  const sanitized = enforceEnglishPracticeProposal({
    reply: 'Nice sentence!',
    action: 'CREATE_FILE',
    requestCategory: 'agent',
    endScheduledAt: '2026-12-15T10:00:00Z',
    mailProvider: 'GMAIL',
    path: '/tmp/test.txt',
    destinationPath: '/tmp/other.txt',
    command: 'ls',
    url: 'https://example.com',
  })
  assert.equal(sanitized.action, 'NONE')
  assert.equal(sanitized.requestCategory, null)
  assert.equal(sanitized.endScheduledAt, null)
  assert.equal(sanitized.mailProvider, null)
  assert.equal(sanitized.path, null)
  assert.equal(sanitized.destinationPath, null)
  assert.equal(sanitized.command, null)
  assert.equal(sanitized.url, null)
})
