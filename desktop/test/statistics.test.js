import test from 'node:test'
import assert from 'node:assert/strict'
import { percentage, sevenDayHistory } from '../src/utils/statistics.js'

test('percentages never produce NaN or Infinity for empty totals', () => {
  assert.equal(percentage(0, 0), null)
  assert.equal(percentage(5, 0), null)
  assert.equal(percentage(3, 4), 75)
})

test('seven-day history always returns seven normalized days', () => {
  const history = sevenDayHistory({ tasks: [], habits: [], notes: [] }, '2026-07-18')
  assert.equal(history.length, 7)
  assert.equal(history[0].date, '2026-07-12')
  assert.equal(history[6].date, '2026-07-18')
  assert.ok(history.every((day) => day.total === 0))
})
