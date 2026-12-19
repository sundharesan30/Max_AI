const test = require('node:test')
const assert = require('node:assert/strict')
const { nextOccurrence } = require('../electron/notificationManager.cjs')
const { PET_CHARACTERS, validReminder, validScreenPoint } = require('../electron/ipcHandlers.cjs')
const { resolveAppPath } = require('../electron/appProtocol.cjs')

test('monthly desktop reminders clamp to the final day of short months', () => {
  const next = nextOccurrence(
    { date: '2026-01-31', time: '19:00', repeat: 'monthly' },
    new Date(2026, 1, 1, 0, 0),
  )
  assert.equal(next.getFullYear(), 2026)
  assert.equal(next.getMonth(), 1)
  assert.equal(next.getDate(), 28)
  assert.equal(next.getHours(), 19)
})

test('notification IPC accepts monthly recurrence but rejects arbitrary values', () => {
  const reminder = {
    id: 'reminder-1',
    title: 'Monthly review',
    description: '',
    date: '2026-07-31',
    time: '19:00',
    repeat: 'monthly',
  }
  assert.equal(validReminder(reminder), true)
  assert.equal(validReminder({ ...reminder, repeat: 'whenever' }), false)
})

test('desktop IPC pet choices use the same bounded allowlist as Settings', () => {
  assert.deepEqual([...PET_CHARACTERS].sort(), [
    'kavi-adventurer',
    'miko-collie',
    'nila-guide',
  ])
  assert.equal(PET_CHARACTERS.has('../unsafe'), false)
})

test('pet dragging accepts only bounded finite screen coordinates', () => {
  assert.equal(validScreenPoint({ x: 120, y: -45.5 }), true)
  assert.equal(validScreenPoint({ x: Number.NaN, y: 40 }), false)
  assert.equal(validScreenPoint({ x: 0, y: Number.POSITIVE_INFINITY }), false)
  assert.equal(validScreenPoint({ x: 20_000_000, y: 0 }), false)
  assert.equal(validScreenPoint(['120', '40']), false)
})

test('packaged protocol resolves only files inside the renderer build', () => {
  assert.match(resolveAppPath('/index.html'), /desktop[\\/]dist[\\/]index\.html$/)
  assert.equal(resolveAppPath('/%2e%2e/%2e%2e/server/.env'), null)
})
