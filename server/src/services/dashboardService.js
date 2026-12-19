import { getPrisma } from '../config/database.js'
import { calculateStreaks } from '../utils/habitStreaks.js'
import { dateKeyInZone, dayRangeUtc } from '../utils/timeZone.js'
import { getUserProfile } from './userService.js'

function daysBetween(a, b) {
  return Math.round((new Date(`${b}T12:00:00Z`) - new Date(`${a}T12:00:00Z`)) / 86_400_000)
}

function reminderOccursOn(reminder, dateKey, timeZone) {
  const start = dateKeyInZone(reminder.scheduledAt, timeZone)
  if (start > dateKey) return false
  const difference = daysBetween(start, dateKey)
  if (reminder.repeat === 'DAILY') return true
  if (reminder.repeat === 'WEEKLY') return difference % 7 === 0
  if (reminder.repeat === 'MONTHLY') return start.slice(8) === dateKey.slice(8)
  return start === dateKey
}

export async function getDashboard(userId) {
  const prisma = getPrisma()
  const user = await getUserProfile(userId)
  const today = dateKeyInZone(new Date(), user.timeZone)
  const range = dayRangeUtc(today, user.timeZone)
  const dateValue = new Date(`${today}T00:00:00.000Z`)
  const [pendingTaskCount, dueTodayCount, completedTodayCount, reminders, todayHabitCount, completedHabitCount, nextTask] = await Promise.all([
    prisma.task.count({ where: { userId, completed: false } }),
    prisma.task.count({ where: { userId, completed: false, dueDate: { gte: range.start, lt: range.end } } }),
    prisma.task.count({ where: { userId, completed: true, completedAt: { gte: range.start, lt: range.end } } }),
    prisma.reminder.findMany({ where: { userId, enabled: true }, orderBy: { scheduledAt: 'asc' } }),
    prisma.habit.count({ where: { userId } }),
    prisma.habitCompletion.count({ where: { habit: { userId }, date: dateValue } }),
    prisma.task.findFirst({ where: { userId, completed: false, dueDate: { gte: new Date() } }, orderBy: { dueDate: 'asc' } }),
  ])
  const todayReminders = reminders.filter((reminder) => reminderOccursOn(reminder, today, user.timeZone))
  const total = dueTodayCount + completedTodayCount + todayHabitCount
  const done = completedTodayCount + completedHabitCount
  const nextReminder = reminders.find((item) => item.scheduledAt >= new Date())
  const candidates = [
    nextTask && { type: 'task', title: nextTask.title, scheduledAt: nextTask.dueDate },
    nextReminder && { type: 'reminder', title: nextReminder.title, scheduledAt: nextReminder.scheduledAt },
  ].filter(Boolean).sort((a, b) => a.scheduledAt - b.scheduledAt)
  return {
    pendingTaskCount,
    completedTodayCount,
    todayReminderCount: todayReminders.length,
    todayHabitCount,
    completedHabitCount,
    dailyProgress: total ? Math.min(100, Math.round(done / total * 100)) : 0,
    nextActivity: candidates[0] || null,
  }
}

function dateKeys(count, today) {
  return Array.from({ length: count }, (_value, index) => {
    const date = new Date(`${today}T12:00:00Z`)
    date.setUTCDate(date.getUTCDate() + index - count + 1)
    return date.toISOString().slice(0, 10)
  })
}

export async function getProgress(userId, rangeName) {
  const prisma = getPrisma()
  const user = await getUserProfile(userId)
  const count = rangeName === '30d' ? 30 : 7
  const today = dateKeyInZone(new Date(), user.timeZone)
  const keys = dateKeys(count, today)
  const start = dayRangeUtc(keys[0], user.timeZone).start
  const [tasksCompleted, tasksPending, habits, notesCreated, activities] = await Promise.all([
    prisma.task.count({ where: { userId, completedAt: { gte: start } } }),
    prisma.task.count({ where: { userId, completed: false } }),
    prisma.habit.findMany({ where: { userId }, include: { completions: { where: { date: { gte: new Date(`${keys[0]}T00:00:00Z`) } } } } }),
    prisma.note.count({ where: { userId, createdAt: { gte: start } } }),
    prisma.activity.findMany({ where: { userId, occurredAt: { gte: start } }, select: { occurredAt: true } }),
  ])
  const scheduled = habits.reduce((sum, habit) => sum + keys.filter((key) => habit.frequency === 'DAILY' || habit.selectedDays.includes(new Date(`${key}T12:00:00Z`).getUTCDay())).length, 0)
  const completed = habits.reduce((sum, habit) => sum + habit.completions.length, 0)
  const streaks = habits.map((habit) => calculateStreaks(habit, habit.completions.map((item) => item.date.toISOString().slice(0, 10)), today))
  const grouped = Object.fromEntries(keys.map((key) => [key, 0]))
  activities.forEach((activity) => {
    const key = dateKeyInZone(activity.occurredAt, user.timeZone)
    if (key in grouped) grouped[key] += 1
  })
  return {
    tasksCompleted,
    tasksPending,
    habitCompletionRate: scheduled ? Math.round(completed / scheduled * 100) : 0,
    currentLongestStreak: Math.max(0, ...streaks.map((item) => item.current)),
    bestStreak: Math.max(0, ...streaks.map((item) => item.best)),
    notesCreated,
    dailyActivity: keys.map((date) => ({ date, completed: grouped[date] })),
  }
}
