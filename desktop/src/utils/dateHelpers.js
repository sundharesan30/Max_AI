export function localDateKey(value = new Date()) {
  const date = value instanceof Date ? value : new Date(value)
  if (Number.isNaN(date.getTime())) return ''
  const year = date.getFullYear()
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

export function isValidDateKey(value) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value || '')) return false
  const [year, month, day] = value.split('-').map(Number)
  const date = new Date(year, month - 1, day)
  return date.getFullYear() === year && date.getMonth() === month - 1 && date.getDate() === day
}

export function isValidTime(value) {
  return /^([01]\d|2[0-3]):[0-5]\d$/.test(value || '')
}

export function fromDateKey(value, time = '00:00') {
  if (!isValidDateKey(value) || !isValidTime(time)) return null
  const [year, month, day] = value.split('-').map(Number)
  const [hour, minute] = time.split(':').map(Number)
  return new Date(year, month - 1, day, hour, minute, 0, 0)
}

export function addDays(value, amount) {
  const date = value instanceof Date ? new Date(value) : fromDateKey(value)
  if (!date) return ''
  date.setDate(date.getDate() + amount)
  return localDateKey(date)
}

export function formatDate(value, options = {}) {
  const date = value instanceof Date
    ? value
    : isValidDateKey(value)
      ? fromDateKey(value)
      : new Date(value)
  if (!date) return 'No date'
  if (Number.isNaN(date.getTime())) return 'No date'
  return new Intl.DateTimeFormat(undefined, {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    ...options,
  }).format(date)
}

export function formatTime(value) {
  if (!isValidTime(value)) return ''
  const [hour, minute] = value.split(':').map(Number)
  return new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit' })
    .format(new Date(2000, 0, 1, hour, minute))
}

export function isToday(value) {
  return value === localDateKey()
}

export function isFutureDate(value) {
  return isValidDateKey(value) && value > localDateKey()
}

export function isPastDateTime(date, time) {
  const target = fromDateKey(date, time)
  return !target || target.getTime() <= Date.now()
}

export function isReminderDueOn(reminder, dateKey) {
  if (!isValidDateKey(reminder?.date) || !isValidDateKey(dateKey) || reminder.date > dateKey) return false
  if (reminder.repeat === 'daily') return true
  if (reminder.repeat === 'weekly') {
    const start = fromDateKey(reminder.date)
    const target = fromDateKey(dateKey)
    return Math.round((target - start) / 86_400_000) % 7 === 0
  }
  if (reminder.repeat === 'monthly') {
    const start = fromDateKey(reminder.date)
    const target = fromDateKey(dateKey)
    const lastDay = new Date(target.getFullYear(), target.getMonth() + 1, 0).getDate()
    return target.getDate() === Math.min(start.getDate(), lastDay)
  }
  return reminder.date === dateKey
}

export function startOfWeek(value = new Date(), weekStartsOn = 1) {
  const date = new Date(value)
  date.setHours(0, 0, 0, 0)
  const delta = (date.getDay() - weekStartsOn + 7) % 7
  date.setDate(date.getDate() - delta)
  return date
}

export function daysForMonth(year, monthIndex) {
  const first = new Date(year, monthIndex, 1)
  const leading = first.getDay()
  const count = new Date(year, monthIndex + 1, 0).getDate()
  const cells = []
  for (let index = 0; index < leading; index += 1) cells.push(null)
  for (let day = 1; day <= count; day += 1) cells.push(new Date(year, monthIndex, day))
  while (cells.length % 7) cells.push(null)
  return cells
}

export function parseNaturalDate(text, now = new Date()) {
  const lower = text.toLowerCase()
  if (/\btomorrow\b/.test(lower)) return addDays(now, 1)
  if (/\btoday\b/.test(lower)) return localDateKey(now)
  const iso = lower.match(/\b(\d{4}-\d{2}-\d{2})\b/)
  if (iso && isValidDateKey(iso[1])) return iso[1]

  const named = lower.match(/\b(\d{1,2})\s+(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:tember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)(?:\s+(\d{4}))?\b/i)
  if (!named) return ''
  const months = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec']
  const month = months.indexOf(named[2].slice(0, 3).toLowerCase())
  let year = named[3] ? Number(named[3]) : now.getFullYear()
  let result = localDateKey(new Date(year, month, Number(named[1])))
  if (!named[3] && result < localDateKey(now)) {
    year += 1
    result = localDateKey(new Date(year, month, Number(named[1])))
  }
  return result
}

export function parseNaturalTime(text) {
  const match = text.match(/\b(?:at\s+)?(\d{1,2})(?::(\d{2}))?\s*(am|pm)\b/i)
  if (match) {
    let hour = Number(match[1]) % 12
    if (match[3].toLowerCase() === 'pm') hour += 12
    const minute = Number(match[2] || 0)
    if (minute > 59) return ''
    return `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`
  }
  const twentyFour = text.match(/\b(?:at\s+)([01]?\d|2[0-3]):([0-5]\d)\b/i)
  return twentyFour
    ? `${String(Number(twentyFour[1])).padStart(2, '0')}:${twentyFour[2]}`
    : ''
}
