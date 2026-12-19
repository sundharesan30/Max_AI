import test from 'node:test'
import assert from 'node:assert/strict'
import { parseAssistantCommand, supportedAssistantActions } from '../src/utils/assistantParser.js'
import { shouldAutoRunAssistantAction } from '../src/utils/assistantActionSafety.js'

test('parseAssistantCommand correctly parses unread emails and email composition requests', () => {
  const unread = parseAssistantCommand('read my unread emails')
  assert.equal(unread.action, 'read_unread_emails')
  assert.equal(unread.requiresConfirmation, false)

  const email = parseAssistantCommand('send email to alex@example.com about Project updates')
  assert.equal(email.action, 'compose_email')
  assert.equal(email.requiresConfirmation, true)
  assert.equal(email.data.recipient, 'alex@example.com')
  assert.equal(email.data.subject, 'Project updates')
  assert.match(email.data.body, /Project updates/)

  assert.ok(supportedAssistantActions.includes('read_unread_emails'))
  assert.ok(supportedAssistantActions.includes('compose_email'))
})

test('email actions require explicit user confirmation proposal and are never autorun', () => {
  assert.equal(shouldAutoRunAssistantAction('COMPOSE_EMAIL', true), false)
  assert.equal(shouldAutoRunAssistantAction('compose_email', true), false)
  assert.equal(shouldAutoRunAssistantAction('SEND_EMAIL', true), false)
})
