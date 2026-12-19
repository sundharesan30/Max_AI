import test from 'node:test'
import assert from 'node:assert/strict'
import request from 'supertest'
import { configureTestEnvironment } from '../test-support/setup.js'

configureTestEnvironment()
const { setPrismaForTests } = await import('../src/config/database.js')
const { createAccessToken } = await import('../src/utils/authTokens.js')
const { createApp } = await import('../src/app.js')
const {
  listSubjects,
  createSubject,
  updateSubject,
  deleteSubject
} = await import('../src/services/academicDataService.js')

const app = createApp()

test('academic data service lists subjects matching authenticated userId', async () => {
  let receivedWhere
  setPrismaForTests({
    subject: {
      async findMany({ where }) {
        receivedWhere = where
        return [{ id: 'sub-1', name: 'Math', userId: where.userId }]
      }
    }
  })

  const results = await listSubjects('user-A')
  assert.equal(results.length, 1)
  assert.deepEqual(receivedWhere, { userId: 'user-A' })
})

test('academic data operations isolate user data and throw 404 on access denied', async () => {
  setPrismaForTests({
    subject: {
      async findFirst({ where }) {
        // Return null if userId doesn't match
        return where.id === 'sub-1' && where.userId === 'user-A' ? { id: 'sub-1', userId: 'user-A' } : null
      },
      async update({ where, data }) {
        return { id: 'sub-1', ...data }
      }
    }
  })

  // user-A can update sub-1
  const updated = await updateSubject('user-A', 'sub-1', { name: 'New Math' })
  assert.ok(updated)

  // user-B gets 404 not found
  await assert.rejects(() => updateSubject('user-B', 'sub-1', { name: 'New Math' }), (error) => error.status === 404)
})

test('academic and analysis HTTP endpoints enforce JWT authentication', async () => {
  // Empty token get overview should return 401
  await request(app).get('/api/analysis/overview').expect(401)
  await request(app).get('/api/academic/subjects').expect(401)
})

test('academic endpoints route successfully with valid token', async () => {
  const token = createAccessToken('user-123')
  
  setPrismaForTests({
    subject: {
      async findMany({ where }) {
        assert.equal(where.userId, 'user-123')
        return [{ id: 'sub-x', name: 'Physics', userId: 'user-123' }]
      }
    }
  })

  const res = await request(app)
    .get('/api/academic/subjects')
    .set('Authorization', `Bearer ${token}`)
    .expect(200)

  assert.equal(res.body.success, true)
  assert.equal(res.body.data[0].name, 'Physics')
})

test('analysis overview endpoint computes and routes successfully', async () => {
  const token = createAccessToken('user-123')
  
  setPrismaForTests({
    user: {
      async findUnique({ where }) {
        return { id: 'user-123', name: 'Sundhar', timeZone: 'Asia/Kolkata' }
      }
    },
    subject: { async findMany() { return [] } },
    exam: { async findMany() { return [] } },
    syllabusTopic: { async findMany() { return [] } },
    studySession: { async findMany() { return [] } },
    dailyGoal: { async findMany() { return [] } },
    task: { async findMany() { return [] } },
    habit: { async findMany() { return [] } },
    habitCompletion: { async findMany() { return [] } }
  })

  const res = await request(app)
    .get('/api/analysis/overview?period=week')
    .set('Authorization', `Bearer ${token}`)
    .expect(200)

  assert.equal(res.body.success, true)
  assert.equal(res.body.data.period, 'week')
  assert.equal(res.body.data.summary.productivityScore, 100) // Default 100 with no items
})
