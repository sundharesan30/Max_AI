import test from 'node:test'
import assert from 'node:assert/strict'
import { deterministicProposal } from '../src/services/assistantService.js'
import {
  MAX_TOOL_STEPS,
  actionFingerprint,
  classifyIntent,
  evaluateOrchestrationPermissions,
  isDuplicateToolAction,
  sanitizeToolObservation,
} from '../src/services/orchestratorService.js'
import { assistantMessageSchema } from '../src/validators/assistantSchemas.js'

test('sanitizeToolObservation redacts secrets and bounds local desktop outputs', () => {
  const dirty = {
    step: 1,
    actionType: 'READ_FILE',
    status: 'executed',
    path: 'C:\\Projects\\myassisstance\\config.txt',
    content: 'OPENAI_API_KEY=sk-proj-abcdefghijklmnopqrstuvwxyz12345\nAuthorization: Bearer eyJhbGciOiJIUzI1NiJ9.abcdef123456\nhello=world',
    chainOfThought: 'should be stripped',
  }
  const clean = sanitizeToolObservation(dirty)
  assert.equal(clean.step, 1)
  assert.equal(clean.actionType, 'READ_FILE')
  assert.equal(clean.status, 'executed')
  assert.doesNotMatch(clean.summary, /sk-proj-/)
  assert.doesNotMatch(clean.summary, /eyJhbGciOiJIUzI1NiJ9/)
  assert.doesNotMatch(clean.summary, /chainOfThought/)
  assert.match(clean.summary, /\[REDACTED/)
  assert.match(clean.summary, /hello=world/)
})

test('duplicate action detection prevents repeating identical tool steps inside a 3-step cycle', () => {
  assert.equal(MAX_TOOL_STEPS, 3)
  const fp1 = actionFingerprint('SEARCH_FILES', { path: 'C:\\Projects\\App', query: 'package.json' })
  const fp2 = actionFingerprint('READ_FILE', { path: 'C:\\Projects\\App\\package.json' })
  assert.ok(fp1 && fp2 && fp1 !== fp2)
  assert.equal(isDuplicateToolAction('search_files', { path: ' c:\\projects\\app ', query: 'PACKAGE.JSON' }, [fp1]), true)
  assert.equal(isDuplicateToolAction('READ_FILE', { path: 'C:\\Projects\\App\\package.json' }, [fp1]), false)
})

test('assistantMessageSchema accepts bounded sanitized toolObservations up to 3 steps and rejects invalid steps', () => {
  const valid = assistantMessageSchema.safeParse({
    conversationId: 'conv-123',
    message: 'What Express version is used?',
    toolObservations: [
      { step: 1, actionType: 'SEARCH_FILES', status: 'executed', summary: 'Found package.json' },
      { step: 2, actionType: 'READ_FILE', status: 'executed', summary: 'express: ^5.1.0' },
    ],
    executedActionFingerprints: ['SEARCH_FILES|c:\\proj||package.json|||'],
  })
  assert.equal(valid.success, true)

  const tooManySteps = assistantMessageSchema.safeParse({
    message: 'Continue',
    toolObservations: [
      { step: 4, actionType: 'READ_FILE', status: 'executed', summary: 'overflow step' },
    ],
  })
  assert.equal(tooManySteps.success, false)
})

test('missing trusted folders set requiresTrustedFolder and permissions guard mutations strictly', () => {
  const noFolderProposal = deterministicProposal('List files in workspace', {
    agentPermissions: { trustedFolders: [] },
  })
  assert.equal(noFolderProposal.action, 'NONE')
  assert.equal(noFolderProposal.requiresTrustedFolder, true)

  const projProposal = deterministicProposal('Find my ResQRoute project', {
    agentPermissions: { trustedFolders: [] },
    projects: [],
  })
  assert.equal(projProposal.requiresTrustedFolder, true)

  const readClass = classifyIntent('Read C:\\Projects\\app\\package.json')
  const readAutoOff = evaluateOrchestrationPermissions(readClass, { agentPermissions: { trustedFolders: ['C:\\Projects\\app'], autoApproveLowRisk: false } }, { action: 'READ_FILE' })
  const readAutoOn = evaluateOrchestrationPermissions(readClass, { agentPermissions: { trustedFolders: ['C:\\Projects\\app'], autoApproveLowRisk: true } }, { action: 'READ_FILE' })
  const editAlwaysConfirm = evaluateOrchestrationPermissions(readClass, { agentPermissions: { trustedFolders: ['C:\\Projects\\app'], autoApproveLowRisk: true } }, { action: 'EDIT_FILE' })
  const cmdAlwaysConfirm = evaluateOrchestrationPermissions(readClass, { agentPermissions: { trustedFolders: ['C:\\Projects\\app'], autoApproveLowRisk: true } }, { action: 'RUN_PROJECT_COMMAND' })

  assert.equal(readAutoOff.approvalRequired, true)
  assert.equal(readAutoOn.approvalRequired, false)
  assert.equal(editAlwaysConfirm.approvalRequired, true)
  assert.equal(cmdAlwaysConfirm.approvalRequired, true)

  const localPathSearch = deterministicProposal('Search C:\\Projects\\myassisstance\\server for package.json', {
    agentPermissions: { trustedFolders: ['C:\\Projects\\myassisstance'] },
  })
  assert.notEqual(localPathSearch.action, 'WEB_SEARCH')
})
