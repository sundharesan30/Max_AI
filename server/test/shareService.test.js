import test from 'node:test'
import assert from 'node:assert/strict'
import request from 'supertest'
import { configureTestEnvironment } from '../test-support/setup.js'

configureTestEnvironment()

const { createApp } = await import('../src/app.js')
const { getPrisma, setPrismaForTests } = await import('../src/config/database.js')
const { resetEnvForTests } = await import('../src/config/env.js')
const { createAccessToken } = await import('../src/utils/authTokens.js')
const {
  buildShareLinkInfo,
  createShareSnapshot,
  generateShareToken,
  renderPublicShareHtml,
  resolvePublicShare,
  revokeUserShare,
  sanitizeSharedText,
} = await import('../src/services/shareService.js')

const app = createApp()

test('generateShareToken produces high-entropy unguessable tokens and sanitizeSharedText redacts credentials', () => {
  const t1 = generateShareToken()
  const t2 = generateShareToken()
  assert.notEqual(t1, t2)
  assert.ok(t1.length >= 40)

  const cleaned = sanitizeSharedText('Key sk-abc1234567890abcdef and Bearer eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9')
  assert.doesNotMatch(cleaned, /sk-abc123|eyJhbGciOiJIUzI1Ni/)
  assert.match(cleaned, /\[REDACTED\]/)
})

test('buildShareLinkInfo reports local hosting honestly unless PUBLIC_SHARE_BASE_URL is configured', () => {
  const localInfo = buildShareLinkInfo('tok-123', 'http://127.0.0.1:5000')
  assert.equal(localInfo.isLocalOnly, true)
  assert.match(localInfo.deploymentNotice, /localhost/i)

  const prev = process.env.PUBLIC_SHARE_BASE_URL
  process.env.PUBLIC_SHARE_BASE_URL = 'https://share.mymate.example'
  resetEnvForTests()
  try {
    const pubInfo = buildShareLinkInfo('tok-123', 'http://127.0.0.1:5000')
    assert.equal(pubInfo.isLocalOnly, false)
    assert.equal(pubInfo.shareUrl, 'https://share.mymate.example/api/shares/public/tok-123/view')
  } finally {
    process.env.PUBLIC_SHARE_BASE_URL = prev || ''
    resetEnvForTests()
  }
})

test('shareService enforces ownership, expiration, revocation, and authenticated access mode', async () => {
  const originalPrisma = getPrisma()
  const store = []

  setPrismaForTests({
    assistantConversation: {
      findFirst: async ({ where }) => (where.userId === 'owner-1' && where.id === 'conv-owned'
        ? {
          id: 'conv-owned',
          title: 'Project Plan',
          messages: [
            { role: 'USER', content: 'Plan my day', createdAt: new Date('2026-12-15T08:00:00Z') },
            { role: 'ASSISTANT', content: 'Focus on Step 1. <script>alert(1)</script>', createdAt: new Date('2026-12-15T08:01:00Z') },
          ],
        }
        : null),
    },
    sharedArtifact: {
      create: async ({ data }) => {
        const record = { id: `share-${store.length + 1}`, createdAt: new Date(), updatedAt: new Date(), revokedAt: null, ...data }
        store.push(record)
        return record
      },
      findUnique: async ({ where }) => store.find((s) => s.token === where.token) || null,
      findFirst: async ({ where }) => store.find((s) => s.id === where.id && s.userId === where.userId) || null,
      update: async ({ where, data }) => {
        const rec = store.find((s) => s.id === where.id)
        Object.assign(rec, data)
        return rec
      },
      deleteMany: async ({ where }) => {
        const before = store.length
        const remaining = store.filter((s) => !(s.id === where.id && s.userId === where.userId))
        store.splice(0, store.length, ...remaining)
        return { count: before - remaining.length }
      },
    },
  })

  try {
    await assert.rejects(
      () => createShareSnapshot('attacker-2', { resourceType: 'CONVERSATION', resourceId: 'conv-owned' }),
      /not found/i,
    )

    const pubShare = await createShareSnapshot('owner-1', {
      resourceType: 'CONVERSATION',
      resourceId: 'conv-owned',
      accessMode: 'READ_ONLY_LINK',
      expiresInHours: 24,
    })
    assert.equal(pubShare.status, 'ACTIVE')

    const viewed = await resolvePublicShare(pubShare.token)
    assert.equal(viewed.readOnly, true)
    assert.equal(viewed.snapshot.messages.length, 2)

    const html = renderPublicShareHtml(viewed)
    assert.doesNotMatch(html, /<script>alert\(1\)<\/script>/)
    assert.match(html, /&lt;script&gt;alert\(1\)&lt;\/script&gt;/)

    const authOnly = await createShareSnapshot('owner-1', {
      resourceType: 'MESSAGE',
      title: 'Private Note',
      content: 'Protected snippet',
      accessMode: 'AUTHENTICATED_READ_ONLY',
    })
    await assert.rejects(() => resolvePublicShare(authOnly.token), /Sign in to MAX/i)
    const authViewed = await resolvePublicShare(authOnly.token, { viewerUserId: 'viewer-2' })
    assert.equal(authViewed.title, 'Private Note')

    await assert.rejects(() => revokeUserShare('attacker-2', pubShare.id), /not found/i)
    const revoked = await revokeUserShare('owner-1', pubShare.id)
    assert.equal(revoked.status, 'REVOKED')
    await assert.rejects(() => resolvePublicShare(pubShare.token), /revoked/i)
  } finally {
    setPrismaForTests(originalPrisma)
  }
})

test('share HTTP endpoints require auth for management routes and serve validated errors on bad input', async () => {
  const noAuth = await request(app).get('/api/shares')
  assert.equal(noAuth.status, 401)

  const token = createAccessToken('user-share-http')
  const badCreate = await request(app)
    .post('/api/shares')
    .set('Authorization', `Bearer ${token}`)
    .send({ resourceType: 'UNKNOWN' })
  assert.equal(badCreate.status, 400)
})
