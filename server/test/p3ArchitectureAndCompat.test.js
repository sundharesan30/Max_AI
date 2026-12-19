import test from 'node:test'
import assert from 'node:assert/strict'
import request from 'supertest'
import { configureTestEnvironment } from '../test-support/setup.js'

configureTestEnvironment()

const { getPrisma, setPrismaForTests } = await import('../src/config/database.js')
const { resetEnvForTests } = await import('../src/config/env.js')
const { createAccessToken } = await import('../src/utils/authTokens.js')
const { createApp } = await import('../src/app.js')

test('legacy academic routes stay backwards-compatible with compatibility header by default and can be cleanly disabled', async () => {
  const originalPrisma = getPrisma()
  const prevFlag = process.env.ENABLE_LEGACY_ACADEMIC_ROUTES
  const token = createAccessToken('user-p3-test')

  setPrismaForTests({
    $queryRaw: async () => [{ '?column?': 1 }],
    subject: {
      findMany: async () => [],
    },
    task: {
      findMany: async () => [],
      count: async () => 0,
    },
  })

  try {
    process.env.ENABLE_LEGACY_ACADEMIC_ROUTES = 'true'
    resetEnvForTests()
    const defaultApp = createApp()

    const legacyRes = await request(defaultApp)
      .get('/api/academic/subjects')
      .set('Authorization', `Bearer ${token}`)
      .expect(200)
    assert.equal(legacyRes.headers['x-max-route-status'], 'legacy-compatibility')

    const dashAuthCheck = await request(defaultApp)
      .get('/api/dashboard')
      .expect(401)
    assert.equal(dashAuthCheck.headers['x-max-route-status'], 'legacy-compatibility')

    process.env.ENABLE_LEGACY_ACADEMIC_ROUTES = 'false'
    resetEnvForTests()
    const trimmedApp = createApp()

    await request(trimmedApp)
      .get('/api/academic/subjects')
      .set('Authorization', `Bearer ${token}`)
      .expect(404)

    await request(trimmedApp)
      .get('/api/dashboard')
      .set('Authorization', `Bearer ${token}`)
      .expect(404)

    await request(trimmedApp)
      .get('/api/health')
      .expect(200)
  } finally {
    if (prevFlag === undefined) delete process.env.ENABLE_LEGACY_ACADEMIC_ROUTES
    else process.env.ENABLE_LEGACY_ACADEMIC_ROUTES = prevFlag
    resetEnvForTests()
    setPrismaForTests(originalPrisma)
  }
})
