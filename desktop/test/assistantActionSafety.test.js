import test from 'node:test'
import assert from 'node:assert/strict'
import {
  isLowRiskAutoAction,
  shouldAutoRunAssistantAction,
} from '../src/utils/assistantActionSafety.js'

test('only allowlisted open and search actions can run without another click', () => {
  assert.equal(isLowRiskAutoAction('OPEN_APPLICATION'), true)
  assert.equal(isLowRiskAutoAction('OPEN_URL'), true)
  assert.equal(isLowRiskAutoAction('OPEN_COLLEGE_MAIL'), true)
  assert.equal(isLowRiskAutoAction('OPEN_MAIL_WEB'), true)
  assert.equal(isLowRiskAutoAction('OPEN_YOUTUBE'), true)
  assert.equal(isLowRiskAutoAction('WEB_SEARCH'), true)

  assert.equal(isLowRiskAutoAction('CREATE_TASK'), false)
  assert.equal(isLowRiskAutoAction('CREATE_REMINDER'), false)
  assert.equal(isLowRiskAutoAction('COMPOSE_EMAIL'), false)
  assert.equal(isLowRiskAutoAction('SEND_EMAIL'), false)
  assert.equal(isLowRiskAutoAction('COMPOSE_WHATSAPP'), false)
  assert.equal(isLowRiskAutoAction('PREPARE_BOOKING'), false)
  assert.equal(isLowRiskAutoAction('DELETE_FILE'), false)
  assert.equal(isLowRiskAutoAction('DELETE_TASK'), false)
})

test('safe actions auto-run only while the user preference is enabled', () => {
  assert.equal(shouldAutoRunAssistantAction('OPEN_YOUTUBE', true), true)
  assert.equal(shouldAutoRunAssistantAction('OPEN_YOUTUBE', false), false)
  assert.equal(shouldAutoRunAssistantAction('COMPOSE_WHATSAPP', true), false)
})
