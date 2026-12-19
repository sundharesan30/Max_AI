import test from 'node:test'
import assert from 'node:assert/strict'
import { addDays, isReminderDueOn, isValidDateKey, localDateKey, parseNaturalDate, parseNaturalTime } from '../src/utils/dateHelpers.js'

test('local date keys do not shift around local midnight', () => {
  assert.equal(localDateKey(new Date(2026, 6, 18, 0, 1)), '2026-07-18')
  assert.equal(localDateKey(new Date(2026, 6, 18, 23, 59)), '2026-07-18')
})

test('date validation rejects impossible calendar dates', () => {
  assert.equal(isValidDateKey('2026-02-28'), true)
  assert.equal(isValidDateKey('2026-02-30'), false)
  assert.equal(isValidDateKey('18-07-2026'), false)
})

test('date arithmetic crosses month and year boundaries', () => {
  assert.equal(addDays('2026-12-31', 1), '2027-01-01')
  assert.equal(addDays('2026-03-01', -1), '2026-02-28')
})

test('natural date and time parsing supports common assistant phrases', () => {
  const now = new Date(2026, 6, 18, 10, 0)
  assert.equal(parseNaturalDate('finish this tomorrow', now), '2026-07-19')
  assert.equal(parseNaturalDate('finish this 20 July', now), '2026-07-20')
  assert.equal(parseNaturalTime('tomorrow at 7 PM'), '19:00')
  assert.equal(parseNaturalTime('at 08:15 am'), '08:15')
})

test('recurring reminders occur only on their valid calendar days', () => {
  assert.equal(isReminderDueOn({ date: '2026-07-18', repeat: 'daily' }, '2026-07-20'), true)
  assert.equal(isReminderDueOn({ date: '2026-07-18', repeat: 'weekly' }, '2026-07-25'), true)
  assert.equal(isReminderDueOn({ date: '2026-07-18', repeat: 'weekly' }, '2026-07-24'), false)
  assert.equal(isReminderDueOn({ date: '2026-01-31', repeat: 'monthly' }, '2026-02-28'), true)
  assert.equal(isReminderDueOn({ date: '2026-01-31', repeat: 'monthly' }, '2026-03-31'), true)
  assert.equal(isReminderDueOn({ date: '2026-01-31', repeat: 'monthly' }, '2026-03-30'), false)
  assert.equal(isReminderDueOn({ date: '2026-07-20', repeat: 'daily' }, '2026-07-18'), false)
})
