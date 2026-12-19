import test from 'node:test'
import assert from 'node:assert/strict'
import request from 'supertest'
import { configureTestEnvironment } from '../test-support/setup.js'

configureTestEnvironment()

const { createApp } = await import('../src/app.js')
const { classifyActionRisk } = await import('../src/services/agentAuditService.js')
const {
  createAuthorizationUrl,
  decryptTokens,
  encryptTokens,
  providerConfiguration,
} = await import('../src/services/connectorService.js')
const { createAccessToken } = await import('../src/utils/authTokens.js')
const { createProjectSchema } = await import('../src/validators/projectSchemas.js')
const { updatePreferenceSchema } = await import('../src/validators/preferenceSchemas.js')
const { createMemorySchema } = await import('../src/validators/memorySchemas.js')
const { createProactiveJobSchema, updateProactiveJobSchema } = await import('../src/validators/proactiveAssistantSchemas.js')

const app = createApp()

test('classifyActionRisk categorizes low, medium, and high risk computer/service actions', () => {
  assert.equal(classifyActionRisk('OPEN_APPLICATION'), 'LOW')
  assert.equal(classifyActionRisk('LIST_DIRECTORY'), 'LOW')
  assert.equal(classifyActionRisk('READ_FILE'), 'LOW')
  assert.equal(classifyActionRisk('CREATE_FILE'), 'MEDIUM')
  assert.equal(classifyActionRisk('MOVE_FILE'), 'MEDIUM')
  assert.equal(classifyActionRisk('CREATE_CALENDAR_EVENT'), 'MEDIUM')
  assert.equal(classifyActionRisk('SEND_EMAIL'), 'HIGH')
  assert.equal(classifyActionRisk('DELETE_FILE'), 'HIGH')
  assert.equal(classifyActionRisk('RUN_PROJECT_COMMAND'), 'HIGH')
})

test('OAuth token encryption round-trips securely with AES-256-GCM', () => {
  const secretPayload = {
    accessToken: 'ya29.sample-access-token',
    refreshToken: '1//sample-refresh-token',
    expiresAt: 1790000000000,
  }
  const cipherText = encryptTokens(secretPayload)
  assert.doesNotMatch(cipherText, /ya29/)
  assert.doesNotMatch(cipherText, /sample-refresh/)
  const decrypted = decryptTokens(cipherText)
  assert.deepEqual(decrypted, secretPayload)
})

test('OAuth authorization refuses unconfigured server providers instead of simulating', () => {
  const cfg = providerConfiguration('GOOGLE')
  assert.equal(cfg.oauthConfigured, false)
  assert.throws(
    () => createAuthorizationUrl('user-1', 'GOOGLE'),
    /not configured on the server/i,
  )
})

test('MyMate 2.0 validators accept general memory categories, projects, and desktop preferences', () => {
  const mem = createMemorySchema.safeParse({
    category: 'WORK',
    content: 'Prefers TypeScript and Vite for frontend tooling',
    importance: 8,
    source: 'conversation',
    pinned: true,
  })
  assert.equal(mem.success, true)

  const proj = createProjectSchema.safeParse({
    name: 'Personal OS Upgrade',
    description: 'General assistant workspace',
    context: 'Use concise replies.',
    folderPath: 'C:\\Projects\\myassisstance',
  })
  assert.equal(proj.success, true)

  const pref = updatePreferenceSchema.safeParse({
    theme: 'light',
    memoryEnabled: true,
    trustedFolders: ['C:\\Projects\\myassisstance'],
    allowedApps: ['vscode', 'browser', 'calculator'],
  })
  assert.equal(pref.success, true)

  const badPref = updatePreferenceSchema.safeParse({
    trustedFolders: ['C:\\Users\\test\\..\\Windows'],
  })
  assert.equal(badPref.success, false)
})

test('MyMate 2.0 endpoints enforce JWT authentication', async () => {
  for (const [method, url] of [
    ['get', '/api/projects'],
    ['post', '/api/projects'],
    ['get', '/api/preferences'],
    ['put', '/api/preferences'],
    ['get', '/api/connectors/status'],
    ['get', '/api/connectors/email/messages'],
    ['get', '/api/agent/audit'],
  ]) {
    const res = await request(app)[method](url)
    assert.equal(res.status, 401, `${method.toUpperCase()} ${url} must require auth`)
  }
})

test('Authenticated MyMate 2.0 endpoints validate inputs before DB mutations', async () => {
  const token = createAccessToken('user-test-mymate-20')

  const badProj = await request(app)
    .post('/api/projects')
    .set('Authorization', `Bearer ${token}`)
    .send({ name: '' })
  assert.equal(badProj.status, 400)

  const badPref = await request(app)
    .put('/api/preferences')
    .set('Authorization', `Bearer ${token}`)
    .send({ theme: 'neon-purple' })
  assert.equal(badPref.status, 400)

  const badEmail = await request(app)
    .post('/api/connectors/email/send')
    .set('Authorization', `Bearer ${token}`)
    .send({ to: 'invalid-email', subject: 'Hi', body: 'Test' })
  assert.equal(badEmail.status, 400)

  const badCompare = await request(app)
    .post('/api/assistant/documents/analyze')
    .set('Authorization', `Bearer ${token}`)
    .send({ documentIds: [], mode: 'compare' })
  assert.equal(badCompare.status, 400)
})

test('proactive jobs validate durable statuses and require explicit scheduling details', () => {
  const valid = createProactiveJobSchema.safeParse({
    type: 'RESEARCH', title: 'Research accessible hotels', requiresApproval: true,
    dedupeKey: 'research:hotels:2026-12-16',
  })
  assert.equal(valid.success, true)
  assert.equal(updateProactiveJobSchema.safeParse({ status: 'NEEDS_APPROVAL' }).success, true)
  assert.equal(createProactiveJobSchema.safeParse({ type: 'PURCHASE', title: 'Book it' }).success, false)
  assert.equal(updateProactiveJobSchema.safeParse({ status: 'RETRYING' }).success, false)
})
