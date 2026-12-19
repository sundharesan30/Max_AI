import test from 'node:test'
import assert from 'node:assert/strict'
import {
  buildClientToolObservation,
  clientActionFingerprint,
  isLowRiskReadAction,
  shouldAutoRunProposal,
  shouldFeedToolObservationBack,
} from '../src/utils/assistantActionSafety.js'

test('P2 email, calendar, and web research actions follow read/write safety and multi-step observation rules', () => {
  for (const readAction of ['READ_EMAILS', 'LIST_CALENDAR_EVENTS', 'WEB_RESEARCH']) {
    assert.equal(isLowRiskReadAction(readAction), true)
    assert.equal(shouldFeedToolObservationBack(readAction), true)
    assert.equal(shouldAutoRunProposal({
      action: readAction,
      permissionCategory: 'low_risk_read',
      riskLevel: 'LOW',
      autoExecute: true,
    }, { autoApproveLowRisk: true }), true)
    assert.equal(shouldAutoRunProposal({
      action: readAction,
      permissionCategory: 'low_risk_read',
      riskLevel: 'LOW',
      autoExecute: true,
    }, { autoApproveLowRisk: false }), false)
  }

  for (const writeAction of ['SEND_EMAIL', 'COMPOSE_EMAIL', 'CREATE_CALENDAR_EVENT', 'PREPARE_BOOKING']) {
    assert.equal(shouldAutoRunProposal({
      action: writeAction,
      permissionCategory: 'high_risk',
      riskLevel: 'HIGH',
      autoExecute: false,
    }, { autoApproveLowRisk: true, allowAppWebsiteLaunch: true }), false)
  }

  const serverObs = buildClientToolObservation(2, 'READ_EMAILS', {
    serverToolObservation: {
      actionType: 'READ_EMAILS',
      status: 'executed',
      summary: '1. From: alice@example.com | Subject: Sprint Update',
    },
  })
  assert.equal(serverObs.step, 2)
  assert.equal(serverObs.actionType, 'READ_EMAILS')
  assert.equal(serverObs.status, 'executed')
  assert.match(serverObs.summary, /Sprint Update/)

  const calFp1 = clientActionFingerprint('LIST_CALENDAR_EVENTS', { date: '2026-12-17' })
  const calFp2 = clientActionFingerprint('LIST_CALENDAR_EVENTS', { date: '2026-12-18' })
  assert.notEqual(calFp1, calFp2)
})
