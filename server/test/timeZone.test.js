import test from 'node:test'
import assert from 'node:assert/strict'
import { dateKeyInZone, dayRangeUtc, isValidTimeZone, zonedDateTimeToUtc } from '../src/utils/timeZone.js'

test('time zone validation accepts IANA zones and rejects arbitrary text', () => {
  assert.equal(isValidTimeZone('Asia/Kolkata'), true)
  assert.equal(isValidTimeZone('not/a-zone'), false)
})

test('local India times convert to UTC without shifting the intended day', () => {
  assert.equal(zonedDateTimeToUtc('2026-07-18', '19:00', 'Asia/Kolkata').toISOString(), '2026-07-18T13:30:00.000Z')
  assert.equal(dateKeyInZone(new Date('2026-07-17T20:00:00.000Z'), 'Asia/Kolkata'), '2026-07-18')
})

test('UTC day ranges are half-open and span the local calendar day', () => {
  const range = dayRangeUtc('2026-07-18', 'Asia/Kolkata')
  assert.equal(range.start.toISOString(), '2026-07-17T18:30:00.000Z')
  assert.equal(range.end.toISOString(), '2026-07-18T18:30:00.000Z')
})
