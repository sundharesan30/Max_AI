import test from 'node:test'
import assert from 'node:assert/strict'
import request from 'supertest'
import { configureTestEnvironment } from '../test-support/setup.js'

configureTestEnvironment()

const { createApp } = await import('../src/app.js')
const { createAccessToken } = await import('../src/utils/authTokens.js')
const {
  generateDeliverableArtifact,
  verifyGeneratedArtifact,
} = await import('../src/services/artifactGeneratorService.js')

const app = createApp()

test('artifactGeneratorService creates verified real PDF, DOCX, PPTX, XLSX, CSV, HTML, and Markdown binaries', async () => {
  const cases = [
    { kind: 'resume', format: 'pdf', title: 'Sundhar Resume', magic: '%PDF-' },
    { kind: 'cover_letter', format: 'docx', title: 'Cover Letter', pk: true },
    { kind: 'presentation', format: 'pptx', title: 'Q1 Roadmap Deck', pk: true },
    {
      kind: 'spreadsheet',
      format: 'xlsx',
      title: 'Expense Tracker',
      tableRows: [['Item', 'Cost'], ['Laptop', 850]],
      pk: true,
    },
    { kind: 'csv', format: 'csv', title: 'Contacts', tableRows: [['Name', 'City'], ['Asha', 'Chennai']] },
    { kind: 'website', format: 'html', title: 'Personal Portfolio' },
    { kind: 'documentation', format: 'md', title: 'API Architecture' },
  ]

  for (const spec of cases) {
    const res = await generateDeliverableArtifact({
      ...spec,
      prompt: '- Built reliable systems\n- Automated tests',
    })
    assert.equal(res.verified, true, `${spec.format} should be verified`)
    assert.ok(res.sizeBytes > 0, `${spec.format} must be non-empty`)
    const buf = Buffer.from(res.base64, 'base64')
    assert.equal(verifyGeneratedArtifact(spec.format, buf), true)
    if (spec.magic) assert.equal(buf.subarray(0, spec.magic.length).toString('ascii'), spec.magic)
    if (spec.pk) assert.equal(buf[0] === 0x50 && buf[1] === 0x4b, true, `${spec.format} must have ZIP PK signature`)
  }
})

test('verifyGeneratedArtifact rejects empty or corrupted buffers instead of claiming success', () => {
  assert.throws(() => verifyGeneratedArtifact('pdf', Buffer.from('not a pdf')), /PDF verification failed/i)
  assert.throws(() => verifyGeneratedArtifact('docx', Buffer.from('plain text')), /DOCX verification failed/i)
  assert.throws(() => verifyGeneratedArtifact('csv', Buffer.alloc(0)), /empty buffer/i)
})

test('POST /api/artifacts/generate enforces JWT auth, validates payload, and returns verified artifact', async () => {
  const unauth = await request(app).post('/api/artifacts/generate').send({ title: 'Test' })
  assert.equal(unauth.status, 401)

  const token = createAccessToken('user-artifact-1')
  const invalid = await request(app)
    .post('/api/artifacts/generate')
    .set('Authorization', `Bearer ${token}`)
    .send({ format: 'exe', title: 'Bad' })
  assert.equal(invalid.status, 400)

  const okRes = await request(app)
    .post('/api/artifacts/generate')
    .set('Authorization', `Bearer ${token}`)
    .send({
      kind: 'report',
      format: 'pdf',
      title: 'Weekly Status Report',
      prompt: 'All milestones verified cleanly.',
    })
  assert.equal(okRes.status, 201)
  assert.equal(okRes.body.data.verified, true)
  assert.equal(okRes.body.data.format, 'pdf')
  assert.match(okRes.body.data.filename, /^weekly-status-report\.pdf$/)
})
