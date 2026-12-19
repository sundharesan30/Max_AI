import { addDays, localDateKey } from './dateHelpers.js'

export function isHabitScheduled(habit, dateKey) {
  if (habit.frequency === 'daily') return true
  const [year, month, day] = dateKey.split('-').map(Number)
  return habit.selectedDays.includes(new Date(year, month - 1, day).getDay())
}

export function toggleHabitDate(habit, dateKey = localDateKey()) {
  const completed = new Set(habit.completedDates)
  if (completed.has(dateKey)) completed.delete(dateKey)
  else completed.add(dateKey)
  return { ...habit, completedDates: [...completed].sort() }
}

export function habitStreaks(habit, today = localDateKey()) {
  const completed = new Set(habit.completedDates)
  const first = habit.createdAt ? localDateKey(habit.createdAt) : today
  let cursor = first
  let run = 0
  let best = 0
  while (cursor <= today) {
    if (isHabitScheduled(habit, cursor)) {
      if (completed.has(cursor)) {
        run += 1
        best = Math.max(best, run)
      } else {
        run = 0
      }
    }
    cursor = addDays(cursor, 1)
  }

  let current = 0
  cursor = today
  while (cursor >= first) {
    if (isHabitScheduled(habit, cursor)) {
      if (!completed.has(cursor)) break
      current += 1
    }
    cursor = addDays(cursor, -1)
  }
  return { current, best }
}

export function lastSevenDays(today = localDateKey()) {
  return Array.from({ length: 7 }, (_value, index) => addDays(today, index - 6))
}

export function weeklyHabitRate(habit, today = localDateKey()) {
  const days = lastSevenDays(today).filter((day) => isHabitScheduled(habit, day))
  if (!days.length) return null
  const completed = days.filter((day) => habit.completedDates.includes(day)).length
  return Math.round((completed / days.length) * 100)
}
