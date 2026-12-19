import test from 'node:test'
import assert from 'node:assert/strict'
import { habitStreaks, isHabitScheduled, toggleHabitDate, weeklyHabitRate } from '../src/utils/habitHelpers.js'

function habit(overrides = {}) {
  return { id: 'h1', name: 'Read', frequency: 'daily', selectedDays: [], completedDates: [], createdAt: '2026-07-14T08:00:00.000Z', ...overrides }
}

test('toggling a completion never creates duplicate dates', () => {
  const once = toggleHabitDate(habit(), '2026-07-18')
  assert.deepEqual(once.completedDates, ['2026-07-18'])
  const undone = toggleHabitDate(once, '2026-07-18')
  assert.deepEqual(undone.completedDates, [])
})

test('a missed scheduled day resets the current streak but preserves the best', () => {
  const result = habitStreaks(habit({ completedDates: ['2026-07-14', '2026-07-15', '2026-07-17', '2026-07-18'] }), '2026-07-18')
  assert.deepEqual(result, { current: 2, best: 2 })
})

test('selected-day habits ignore unscheduled gaps', () => {
  const selected = habit({ frequency: 'selected', selectedDays: [1, 3, 5], completedDates: ['2026-07-13', '2026-07-15', '2026-07-17'], createdAt: '2026-07-13T08:00:00.000Z' })
  assert.equal(isHabitScheduled(selected, '2026-07-14'), false)
  assert.deepEqual(habitStreaks(selected, '2026-07-17'), { current: 3, best: 3 })
})

test('weekly percentage counts only scheduled days', () => {
  const selected = habit({ frequency: 'selected', selectedDays: [1, 3, 5], completedDates: ['2026-07-13', '2026-07-15', '2026-07-17'] })
  assert.equal(weeklyHabitRate(selected, '2026-07-18'), 100)
})
