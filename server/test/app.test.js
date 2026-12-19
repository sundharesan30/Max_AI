import test from 'node:test'
import assert from 'node:assert/strict'
import request from 'supertest'
import { configureTestEnvironment } from '../test-support/setup.js'

configureTestEnvironment()
const { setPrismaForTests } = await import('../src/config/database.js')
const { createApp } = await import('../src/app.js')
const app = createApp()

test('health endpoint uses the success envelope and returns database status', async () => {
  setPrismaForTests({
    $queryRaw: async () => [{ 1: 1 }]
  })
  const response = await request(app).get('/api/health').expect(200)
  assert.equal(response.body.ok, true)
  assert.equal(response.body.service, 'mymate-server')
  assert.equal(response.body.database, 'connected')
  assert.ok(response.body.timestamp)
})

test('CORS allows PUT method for academic profile update', async () => {
  const response = await request(app)
    .options('/api/academic/profile')
    .set('Origin', 'http://127.0.0.1:5180')
    .set('Access-Control-Request-Method', 'PUT')
  assert.ok(response.status === 200 || response.status === 204)
  assert.equal(response.headers['access-control-allow-origin'], 'http://127.0.0.1:5180')
  assert.ok(response.headers['access-control-allow-methods'].includes('PUT'))
})

test('private routes reject missing authentication', async () => {
  const response = await request(app).get('/api/tasks').expect(401)
  assert.deepEqual(response.body.errors, [])
  assert.equal(response.body.message, 'Authentication required')
})

test('validation rejects bad registration before database access', async () => {
  const response = await request(app).post('/api/auth/register').send({ name: '', email: 'bad', password: 'weak' }).expect(400)
  assert.equal(response.body.success, false)
  assert.equal(response.body.message, 'Validation failed')
  assert.ok(response.body.errors.length >= 3)
})

test('unknown routes do not leak stack traces', async () => {
  const response = await request(app).get('/api/not-real').expect(404)
  assert.equal(response.body.message, 'API route not found')
  assert.equal('stack' in response.body, false)
})
