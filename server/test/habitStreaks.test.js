import test from 'node:test'
import assert from 'node:assert/strict'
import { calculateStreaks, isScheduled } from '../src/utils/habitStreaks.js'

test('missed scheduled days reset current streaks', () => {
  const habit = { frequency: 'DAILY', selectedDays: [], createdAt: new Date('2026-07-14T00:00:00Z') }
  assert.deepEqual(calculateStreaks(habit, ['2026-07-14', '2026-07-15', '2026-07-17', '2026-07-18'], '2026-07-18'), { current: 2, best: 2 })
})

test('non-target weekdays do not break selected-day streaks', () => {
  const habit = { frequency: 'SELECTED_DAYS', selectedDays: [1, 3, 5], createdAt: new Date('2026-07-13T00:00:00Z') }
  assert.equal(isScheduled(habit, '2026-07-14'), false)
  assert.deepEqual(calculateStreaks(habit, ['2026-07-13', '2026-07-15', '2026-07-17'], '2026-07-17'), { current: 3, best: 3 })
})
