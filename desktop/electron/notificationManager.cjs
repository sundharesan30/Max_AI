const fs = require('node:fs')
const path = require('node:path')
const { Notification } = require('electron')

function resolveNotificationIcon() {
  const candidate = path.join(__dirname, 'assets', 'icon.png')
  return fs.existsSync(candidate) ? candidate : undefined
}

const timers = new Map()
const MAX_TIMEOUT = 2_147_000_000

function parseLocalDateTime(date, time) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date)
  const timeMatch = /^(\d{2}):(\d{2})$/.exec(time)
  if (!match || !timeMatch) return null
  const value = new Date(
    Number(match[1]),
    Number(match[2]) - 1,
    Number(match[3]),
    Number(timeMatch[1]),
    Number(timeMatch[2]),
    0,
    0,
  )
  if (
    value.getFullYear() !== Number(match[1]) ||
    value.getMonth() !== Number(match[2]) - 1 ||
    value.getDate() !== Number(match[3]) ||
    value.getHours() !== Number(timeMatch[1]) ||
    value.getMinutes() !== Number(timeMatch[2])
  ) return null
  return value
}

function nextOccurrence(payload, from = new Date()) {
  const initial = parseLocalDateTime(payload.date, payload.time)
  if (!initial) return null
  if (initial > from) return initial
  if (payload.repeat === 'none') return null

  const next = new Date(initial)
  if (payload.repeat === 'daily') {
    while (next <= from) next.setDate(next.getDate() + 1)
  } else if (payload.repeat === 'weekly') {
    while (next <= from) next.setDate(next.getDate() + 7)
  } else if (payload.repeat === 'monthly') {
    const startYear = initial.getFullYear()
    const startMonth = initial.getMonth()
    const startDay = initial.getDate()
    let monthOffset = Math.max(0, (from.getFullYear() - startYear) * 12 + from.getMonth() - startMonth)
    do {
      const targetMonth = startMonth + monthOffset
      const lastDay = new Date(startYear, targetMonth + 1, 0).getDate()
      next.setFullYear(startYear, targetMonth, Math.min(startDay, lastDay))
      next.setHours(initial.getHours(), initial.getMinutes(), 0, 0)
      monthOffset += 1
    } while (next <= from)
  }
  return next
}

function armTimer(payload, target) {
  const delay = target.getTime() - Date.now()
  if (delay <= 0) return

  const timer = setTimeout(() => {
    if (delay > MAX_TIMEOUT) {
      armTimer(payload, target)
      return
    }
    if (Notification.isSupported()) {
      const icon = resolveNotificationIcon()
      new Notification({ title: payload.title, body: payload.description || 'MAX reminder', ...(icon ? { icon } : {}) }).show()
    }
    timers.delete(payload.id)
    if (payload.repeat !== 'none') scheduleReminder(payload)
  }, Math.min(delay, MAX_TIMEOUT))

  timers.set(payload.id, timer)
}

function scheduleReminder(payload) {
  cancelReminder(payload.id)
  const target = nextOccurrence(payload)
  if (!target) return { scheduled: false, reason: 'No future occurrence' }
  armTimer(payload, target)
  return { scheduled: true, scheduledFor: target.toISOString() }
}

function cancelReminder(id) {
  const timer = timers.get(id)
  if (timer) clearTimeout(timer)
  timers.delete(id)
  return { cancelled: Boolean(timer) }
}

function showNotification(payload) {
  if (!Notification.isSupported()) return { shown: false }
  const icon = resolveNotificationIcon()
  new Notification({ title: payload.title, body: payload.body || '', ...(icon ? { icon } : {}) }).show()
  return { shown: true }
}

module.exports = { scheduleReminder, cancelReminder, showNotification, nextOccurrence }
