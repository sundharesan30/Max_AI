import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import {
  MAX_TOOL_STEPS,
  buildClientToolObservation,
  clientActionFingerprint,
  isTrustedFolderMissingError,
  shouldAutoRunProposal,
  shouldFeedToolObservationBack,
} from '../src/utils/assistantActionSafety.js'
import { executeApprovedDesktopAction } from '../src/services/desktopService.js'

test('shouldAutoRunProposal permits read-only steps only when autoApproveLowRisk is enabled and never auto-runs mutations', () => {
  const readProposal = { action: 'READ_FILE', permissionCategory: 'low_risk_read', riskLevel: 'LOW', autoExecute: true }
  const editProposal = { action: 'EDIT_FILE', permissionCategory: 'high_risk', riskLevel: 'HIGH', autoExecute: false }
  const cmdProposal = { action: 'RUN_PROJECT_COMMAND', permissionCategory: 'high_risk', riskLevel: 'HIGH', autoExecute: false }

  assert.equal(shouldAutoRunProposal(readProposal, { autoApproveLowRisk: false }), false)
  assert.equal(shouldAutoRunProposal(readProposal, { autoApproveLowRisk: true }), true)
  assert.equal(shouldAutoRunProposal(editProposal, { autoApproveLowRisk: true }), false)
  assert.equal(shouldAutoRunProposal(cmdProposal, { autoApproveLowRisk: true }), false)
  assert.equal(shouldFeedToolObservationBack('READ_FILE'), true)
  assert.equal(shouldFeedToolObservationBack('SEARCH_FILES'), true)
  assert.equal(shouldFeedToolObservationBack('OPEN_APPLICATION'), false)
  assert.equal(MAX_TOOL_STEPS, 3)
})

test('clientActionFingerprint and buildClientToolObservation normalize success, failure, timeout, cancellation, and permission errors', () => {
  assert.equal(
    clientActionFingerprint('READ_FILE', { path: 'C:\\Repo\\package.json' }),
    'READ_FILE|c:\\repo\\package.json|||||',
  )
  const timeoutObs = buildClientToolObservation(2, 'RUN_PROJECT_COMMAND', null, Object.assign(new Error('Desktop step timed out'), { code: 'EXECUTION_TIMEOUT' }))
  assert.equal(timeoutObs.status, 'timed_out')
  const cancelObs = buildClientToolObservation(2, 'SEARCH_FILES', null, Object.assign(new Error('Operation cancelled by user.'), { code: 'CANCELLED' }))
  assert.equal(cancelObs.status, 'cancelled')
  const permErr = new Error('Path "D:\\secret" is outside your trusted folders.')
  assert.equal(isTrustedFolderMissingError(permErr), true)
  const permObs = buildClientToolObservation(1, 'READ_FILE', null, permErr)
  assert.equal(permObs.status, 'permission_denied')
})

test('executeApprovedDesktopAction enforces execution timeouts and signal cancellation via Electron bridge', async () => {
  const origWindow = globalThis.window
  const cancelledRuns = []
  globalThis.window = {
    mymateDesktop: {
      executeAgentStep: () => new Promise(() => {}), // intentionally never resolves
      cancelAgentTask: async (runId) => { cancelledRuns.push(runId); return true },
    },
  }
  try {
    await assert.rejects(
      () => executeApprovedDesktopAction(
        { type: 'SEARCH_FILES', path: 'C:\\Projects\\myassisstance', query: 'package.json' },
        { trustedFolders: ['C:\\Projects\\myassisstance'] },
        { runId: 'run-timeout-test', timeoutMs: 30 },
      ),
      (err) => err?.code === 'EXECUTION_TIMEOUT',
    )
    assert.ok(cancelledRuns.includes('run-timeout-test'))

    const ac = new AbortController()
    const promise = executeApprovedDesktopAction(
      { type: 'READ_FILE', path: 'C:\\Projects\\myassisstance\\package.json' },
      { trustedFolders: ['C:\\Projects\\myassisstance'] },
      { runId: 'run-abort-test', signal: ac.signal, timeoutMs: 5000 },
    )
    setTimeout(() => ac.abort(), 15)
    await assert.rejects(() => promise, (err) => err?.code === 'CANCELLED')
    assert.ok(cancelledRuns.includes('run-abort-test'))
  } finally {
    globalThis.window = origWindow
  }
})

test('AssistantPageCloud and assistantApi wire bounded loop, Trusted Folder picker, and desktop cancellation', async () => {
  const [chatSrc, apiSrc] = await Promise.all([
    readFile(new URL('../src/pages/AssistantPageCloud.jsx', import.meta.url), 'utf8'),
    readFile(new URL('../src/services/assistantApi.js', import.meta.url), 'utf8'),
  ])
  assert.match(chatSrc, /processProposalAndLoop/)
  assert.match(chatSrc, /handlePickTrustedFolderInline/)
  assert.match(chatSrc, /cancelDesktopAgentRun/)
  assert.match(chatSrc, /MAX_TOOL_STEPS/)
  assert.match(apiSrc, /toolObservations/)
  assert.match(apiSrc, /executedActionFingerprints/)
})
