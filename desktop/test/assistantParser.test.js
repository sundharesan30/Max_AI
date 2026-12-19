import test from 'node:test'
import assert from 'node:assert/strict'
import { parseAssistantCommand } from '../src/utils/assistantParser.js'

const now = new Date(2026, 6, 18, 10, 0)

test('task commands produce a structured proposal requiring confirmation', () => {
  const result = parseAssistantCommand('Add a task to complete my React project tomorrow at 7 PM.', now)
  assert.equal(result.action, 'create_task')
  assert.equal(result.requiresConfirmation, true)
  assert.equal(result.data.title, 'Complete my React project')
  assert.equal(result.data.dueDate, '2026-07-19')
  assert.equal(result.data.dueTime, '19:00')
})

test('reminder commands require an explicit time', () => {
  const result = parseAssistantCommand('Remind me to practise Python every day', now)
  assert.equal(result.action, 'create_reminder')
  assert.ok(result.errors.includes('Reminder time is required'))

  const monthly = parseAssistantCommand('Remind me to review my goals every month at 7 PM', now)
  assert.equal(monthly.data.repeat, 'monthly')
  assert.equal(monthly.data.title, 'Review my goals')
})

test('note and habit commands produce supported action names', () => {
  assert.equal(parseAssistantCommand('Save a note: Ask my guide about the database', now).action, 'create_note')
  assert.equal(parseAssistantCommand('Create a daily habit to practise English', now).action, 'create_habit')
})

test('query commands do not request mutation confirmation', () => {
  const result = parseAssistantCommand('Show my pending tasks', now)
  assert.equal(result.action, 'list_pending_tasks')
  assert.equal(result.requiresConfirmation, false)
})

test('unknown input cannot produce a data-changing action', () => {
  const result = parseAssistantCommand('Tell me a joke', now)
  assert.equal(result.action, 'unknown_request')
  assert.equal(result.requiresConfirmation, false)
})
