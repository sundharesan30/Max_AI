import { addDays, isReminderDueOn, localDateKey } from './dateHelpers.js'
import { weeklyHabitRate } from './habitHelpers.js'

export function percentage(value, total) {
  return total > 0 ? Math.round((value / total) * 100) : null
}

export function dashboardStats({ tasks, reminders, habits }) {
  const today = localDateKey()
  const pending = tasks.filter((task) => !task.completed)
  const todayReminders = reminders.filter((reminder) => reminder.enabled && isReminderDueOn(reminder, today))
  const completedHabits = habits.filter((habit) => habit.completedDates.includes(today))
  const dueToday = pending.filter((task) => task.dueDate === today)
  const todayTotal = dueToday.length + habits.length
  const todayDone = tasks.filter((task) => task.completed && localDateKey(task.updatedAt) === today).length + completedHabits.length
  return {
    pendingTasks: pending.length,
    todayReminders: todayReminders.length,
    completedHabits: completedHabits.length,
    dailyProgress: percentage(todayDone, todayTotal),
  }
}

export function sevenDayHistory({ tasks, habits, notes }, today = localDateKey()) {
  return Array.from({ length: 7 }, (_value, index) => {
    const date = addDays(today, index - 6)
    const tasksDone = tasks.filter((task) => task.completed && localDateKey(task.updatedAt) === date).length
    const habitsDone = habits.reduce((sum, habit) => sum + Number(habit.completedDates.includes(date)), 0)
    const notesMade = notes.filter((note) => localDateKey(note.createdAt) === date).length
    return { date, total: tasksDone + habitsDone + notesMade, tasksDone, habitsDone, notesMade }
  })
}

export function overallWeeklyHabitRate(habits, today = localDateKey()) {
  const rates = habits.map((habit) => weeklyHabitRate(habit, today)).filter((rate) => rate !== null)
  return rates.length ? Math.round(rates.reduce((sum, rate) => sum + rate, 0) / rates.length) : null
}
