function partsAt(date, timeZone) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', second: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(date)
  return Object.fromEntries(parts.filter((part) => part.type !== 'literal').map((part) => [part.type, Number(part.value)]))
}

export function isValidTimeZone(timeZone) {
  try {
    new Intl.DateTimeFormat('en', { timeZone }).format()
    return true
  } catch {
    return false
  }
}

export function dateKeyInZone(date = new Date(), timeZone = 'UTC') {
  const parts = partsAt(date, timeZone)
  return `${parts.year}-${String(parts.month).padStart(2, '0')}-${String(parts.day).padStart(2, '0')}`
}

export function zonedDateTimeToUtc(dateKey, time = '00:00', timeZone = 'UTC') {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateKey)
  const clock = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(time)
  if (!match || !clock || !isValidTimeZone(timeZone)) return null
  const desired = Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3]), Number(clock[1]), Number(clock[2]))
  let candidate = new Date(desired)
  for (let index = 0; index < 2; index += 1) {
    const actual = partsAt(candidate, timeZone)
    const represented = Date.UTC(actual.year, actual.month - 1, actual.day, actual.hour, actual.minute, actual.second)
    candidate = new Date(candidate.getTime() + desired - represented)
  }
  return candidate
}

export function dayRangeUtc(dateKey, timeZone = 'UTC') {
  const start = zonedDateTimeToUtc(dateKey, '00:00', timeZone)
  if (!start) return null
  const nextLocal = new Date(`${dateKey}T12:00:00Z`)
  nextLocal.setUTCDate(nextLocal.getUTCDate() + 1)
  const nextKey = nextLocal.toISOString().slice(0, 10)
  return { start, end: zonedDateTimeToUtc(nextKey, '00:00', timeZone) }
}
