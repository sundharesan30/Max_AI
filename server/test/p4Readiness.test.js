import test from 'node:test'
import assert from 'node:assert/strict'
import { configureTestEnvironment } from '../test-support/setup.js'

configureTestEnvironment()

const { getPrisma, setPrismaForTests } = await import('../src/config/database.js')
const { getProviderDiagnosticsReport } = await import('../src/services/assistantService.js')
const { assistantMessageSchema } = await import('../src/validators/assistantSchemas.js')

test('assistantMessageSchema enforces configurable maxToolSteps (1..5) safely', () => {
  const step4ValidWithMax5 = assistantMessageSchema.safeParse({
    message: 'Continue analysis',
    maxToolSteps: 5,
    toolObservations: [
      { step: 4, actionType: 'READ_FILE', status: 'executed', summary: 'Observed file content' },
    ],
  })
  assert.equal(step4ValidWithMax5.success, true)

  const step4RejectedWithMax3 = assistantMessageSchema.safeParse({
    message: 'Continue analysis',
    maxToolSteps: 3,
    toolObservations: [
      { step: 4, actionType: 'READ_FILE', status: 'executed', summary: 'Should overflow limit 3' },
    ],
  })
  assert.equal(step4RejectedWithMax3.success, false)
})

test('getProviderDiagnosticsReport reports DB, server, voice, and OAuth config without exposing credentials', async () => {
  const originalPrisma = getPrisma()
  setPrismaForTests({
    $queryRaw: async () => [{ '?column?': 1 }],
  })
  try {
    const report = await getProviderDiagnosticsReport()
    assert.equal(report.database.status, 'connected')
    assert.equal(typeof report.database.latencyMs, 'number')
    assert.equal(report.server.status, 'online')
    assert.equal(typeof report.voice.localSpeechFallback, 'boolean')
    assert.equal(typeof report.connectors.googleOAuthConfigured, 'boolean')
    assert.equal(typeof report.connectors.microsoftOAuthConfigured, 'boolean')
    const serialized = JSON.stringify(report)
    assert.doesNotMatch(serialized, /JWT_SECRET|OPENAI_API_KEY|GROQ_API_KEY/)
  } finally {
    setPrismaForTests(originalPrisma)
  }
})
