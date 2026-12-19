import test from 'node:test'
import assert from 'node:assert/strict'
import {
  INTENT_DOMAINS,
  buildExecutionPlan,
  classifyIntent,
  evaluateOrchestrationPermissions,
  finalizeOrchestration,
  orchestrateTurnPrecheck,
  sanitizeOrchestrationReport,
} from '../src/services/orchestratorService.js'
import { deterministicProposal, validatedProposalPayload } from '../src/services/assistantService.js'

test('classifyIntent identifies all primary domains and multi-step workflows', () => {
  assert.equal(INTENT_DOMAINS.length, 10)
  assert.equal(classifyIntent('What is polymorphism?').primaryIntent, 'conversation')
  assert.equal(classifyIntent('Search the web for latest Vite 8 changelog').primaryIntent, 'internet_research')
  assert.equal(classifyIntent('Open VS Code').primaryIntent, 'computer_operation')
  assert.equal(classifyIntent('List files in my project folder').primaryIntent, 'file_operation')
  assert.equal(classifyIntent('Send an email to alex@example.com saying Hi').primaryIntent, 'email_communication')
  assert.equal(classifyIntent('Find flights from Chennai to Delhi tomorrow').primaryIntent, 'booking_research')
  assert.equal(classifyIntent('Remind me tomorrow to call Mom').primaryIntent, 'calendar_management')
  assert.equal(classifyIntent('Run npm test and fix the failing test in repo').primaryIntent, 'project_development')
  assert.equal(classifyIntent('Create a professional resume PDF for me').primaryIntent, 'document_creation')

  const multi = classifyIntent('Search the web for AI trends and create a PDF report and send an email to sam@example.com')
  assert.equal(multi.primaryIntent, 'multi_step_task')
  assert.equal(multi.multiStep, true)
  assert.ok(multi.domains.includes('document_creation'))
  assert.ok(multi.domains.includes('email_communication'))
})

test('classifyIntent detects missing essentials without guessing', () => {
  const missingEmail = classifyIntent('Send an email saying hello')
  assert.ok(missingEmail.missingInfo.includes('recipient_email'))

  const missingRoute = classifyIntent('Book a flight tomorrow')
  assert.ok(missingRoute.missingInfo.includes('destination_or_origin'))
})

test('evaluateOrchestrationPermissions enforces high-risk approval even when autoApproveLowRisk is true', () => {
  const context = {
    agentPermissions: {
      trustedFolders: [],
      allowedApps: ['vscode'],
      autoApproveLowRisk: true,
    },
    connectedServices: [],
  }
  const classification = classifyIntent('Delete file notes.txt')
  const perms = evaluateOrchestrationPermissions(classification, context, { action: 'DELETE_FILE' })
  assert.equal(perms.riskLevel, 'HIGH')
  assert.equal(perms.approvalRequired, true)
  assert.ok(perms.hints.some((h) => /trusted desktop folders/i.test(h)))
})

test('sanitizeOrchestrationReport removes private chain-of-thought and credentials', () => {
  const sanitized = sanitizeOrchestrationReport({
    intent: 'document_creation',
    domains: ['document_creation'],
    summary: 'Created summary',
    chainOfThought: 'Secret internal chain of thought',
    rawReasoning: 'Do not expose',
    secret: 'sk-12345',
    steps: [
      { id: 's1', label: 'Generated report', detail: 'PDF prepared', status: 'completed', riskLevel: 'LOW', internalPrompt: 'SYSTEM SECRET' },
    ],
  })

  const serialized = JSON.stringify(sanitized)
  assert.doesNotMatch(serialized, /chainOfThought|rawReasoning|internalPrompt|sk-12345|Secret internal/i)
  assert.equal(sanitized.steps.length, 1)
})

test('orchestrateTurnPrecheck and finalizeOrchestration produce verifiable bounded progress', () => {
  const precheck = orchestrateTurnPrecheck({
    message: 'Plan my day and remind me at 5pm',
    context: { agentPermissions: { trustedFolders: ['C:\\Projects'], allowedApps: ['vscode'] }, connectedServices: [] },
  })
  const report = finalizeOrchestration({
    precheck,
    proposal: { action: 'CREATE_REMINDER', reply: 'Reminder proposed.' },
    status: { mode: 'ai', model: 'gpt-4o-mini', fallbackActive: false },
    action: { id: 'act-1', type: 'CREATE_REMINDER' },
  })
  assert.equal(report.verification.awaitingApproval, true)
  assert.ok(report.steps.some((s) => s.status === 'awaiting_approval'))
  assert.ok(buildExecutionPlan({ classification: precheck.classification, permissionCheck: precheck.permissionCheck }).length >= 2)
})

test('chat deterministic proposals handle trusted VS Code and folder organization requests cleanly', () => {
  const ctx = {
    timeZone: 'Asia/Kolkata',
    activeProject: { folderPath: 'C:\\Projects\\myassisstance' },
    agentPermissions: { trustedFolders: ['C:\\Projects\\myassisstance'], allowedApps: ['vscode'] },
  }
  const vscodeProp = deterministicProposal('Open my project in vs code', ctx)
  assert.equal(vscodeProp.action, 'OPEN_FOLDER')
  assert.equal(vscodeProp.path, 'C:\\Projects\\myassisstance')
  assert.equal(vscodeProp.openInVscode, true)
  assert.deepEqual(validatedProposalPayload(vscodeProp), { path: 'C:\\Projects\\myassisstance', openInVscode: true })

  const orgProp = deterministicProposal('Organize folder C:\\Projects\\Downloads', ctx)
  assert.equal(orgProp.action, 'ORGANIZE_FOLDER')
  assert.equal(orgProp.path, 'C:\\Projects\\Downloads')
  assert.deepEqual(validatedProposalPayload(orgProp), { path: 'C:\\Projects\\Downloads' })
})
