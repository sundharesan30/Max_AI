function addDays(dateKey, amount) {
  const date = new Date(`${dateKey}T12:00:00Z`)
  date.setUTCDate(date.getUTCDate() + amount)
  return date.toISOString().slice(0, 10)
}

function weekday(dateKey) {
  return new Date(`${dateKey}T12:00:00Z`).getUTCDay()
}

export function isScheduled(habit, dateKey) {
  return habit.frequency === 'DAILY' || habit.selectedDays.includes(weekday(dateKey))
}

export function calculateStreaks(habit, completedDates, today) {
  const completed = new Set(completedDates)
  const first = habit.createdAt ? habit.createdAt.toISOString().slice(0, 10) : today
  let cursor = first
  let run = 0
  let best = 0
  while (cursor <= today) {
    if (isScheduled(habit, cursor)) {
      if (completed.has(cursor)) { run += 1; best = Math.max(best, run) } else run = 0
    }
    cursor = addDays(cursor, 1)
  }
  let current = 0
  cursor = today
  while (cursor >= first) {
    if (isScheduled(habit, cursor)) {
      if (!completed.has(cursor)) break
      current += 1
    }
    cursor = addDays(cursor, -1)
  }
  return { current, best }
}
