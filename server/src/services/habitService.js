import { getPrisma } from '../config/database.js'
import { ApiError, notFound } from '../utils/apiError.js'
import { calculateStreaks } from '../utils/habitStreaks.js'
import { dateKeyInZone } from '../utils/timeZone.js'
import { recordActivity } from './activityService.js'
import { getUserProfile } from './userService.js'

function completionDate(dateKey) {
  return new Date(`${dateKey}T00:00:00.000Z`)
}

function normalizeHabit(habit, today) {
  const dates = habit.completions.map((item) => item.date.toISOString().slice(0, 10))
  return { ...habit, completions: dates, streaks: calculateStreaks(habit, dates, today) }
}

export async function listHabits(userId) {
  const [user, habits] = await Promise.all([getUserProfile(userId), getPrisma().habit.findMany({ where: { userId }, include: { completions: { orderBy: { date: 'asc' } } }, orderBy: { createdAt: 'asc' } })])
  const today = dateKeyInZone(new Date(), user.timeZone)
  return habits.map((habit) => normalizeHabit(habit, today))
}

export async function createHabit(userId, input) {
  return getPrisma().habit.create({ data: { ...input, selectedDays: [...new Set(input.selectedDays)].sort(), userId }, include: { completions: true } })
}

export async function updateHabit(userId, id, input) {
  return getPrisma().$transaction(async (tx) => {
    const current = await tx.habit.findFirst({ where: { id, userId } })
    if (!current) throw notFound('Habit')
    const data = { ...input }
    if (data.selectedDays) data.selectedDays = [...new Set(data.selectedDays)].sort()
    const frequency = data.frequency || current.frequency
    const selectedDays = data.selectedDays || current.selectedDays
    if (frequency === 'SELECTED_DAYS' && !selectedDays.length) throw new ApiError(400, 'Selected-day habits require at least one weekday')
    return tx.habit.update({ where: { id }, data, include: { completions: true } })
  })
}

export async function deleteHabit(userId, id) {
  const result = await getPrisma().habit.deleteMany({ where: { id, userId } })
  if (!result.count) throw notFound('Habit')
}

export async function completeHabit(userId, id, dateKey) {
  return getPrisma().$transaction(async (tx) => {
    const habit = await tx.habit.findFirst({ where: { id, userId } })
    if (!habit) throw notFound('Habit')
    try {
      const completion = await tx.habitCompletion.create({ data: { habitId: id, date: completionDate(dateKey) } })
      await recordActivity(tx, { userId, type: 'HABIT_COMPLETED', entityId: habit.id, title: habit.name })
      return completion
    } catch (error) {
      if (error.code === 'P2002') throw new ApiError(409, 'This habit is already completed for that date')
      throw error
    }
  })
}

export async function undoHabitCompletion(userId, id, dateKey) {
  const habit = await getPrisma().habit.findFirst({ where: { id, userId }, select: { id: true } })
  if (!habit) throw notFound('Habit')
  const result = await getPrisma().habitCompletion.deleteMany({ where: { habitId: id, date: completionDate(dateKey) } })
  if (!result.count) throw notFound('Habit completion')
}
