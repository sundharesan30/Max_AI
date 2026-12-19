import { getPrisma } from '../config/database.js'
import { ApiError, notFound } from '../utils/apiError.js'
import { recordActivity } from './activityService.js'

function reminderData(input) {
  const data = { ...input }
  if ('scheduledAt' in data) data.scheduledAt = new Date(data.scheduledAt)
  return data
}

function validateFuture(data, current = {}) {
  const scheduledAt = data.scheduledAt || current.scheduledAt
  const enabled = data.enabled ?? current.enabled ?? true
  if (enabled && scheduledAt && new Date(scheduledAt).getTime() <= Date.now()) throw new ApiError(400, 'Choose a future reminder time')
}

export async function listReminders(userId, query) {
  const where = { userId }
  if (query.enabled) where.enabled = query.enabled === 'true'
  if (query.upcoming === 'true') where.OR = [{ scheduledAt: { gte: new Date() } }, { repeat: { not: 'NONE' } }]
  const skip = (query.page - 1) * query.limit
  const prisma = getPrisma()
  const [items, total] = await Promise.all([prisma.reminder.findMany({ where, orderBy: { scheduledAt: 'asc' }, skip, take: query.limit }), prisma.reminder.count({ where })])
  return { items, page: query.page, limit: query.limit, total }
}

export async function getReminder(userId, id) {
  const reminder = await getPrisma().reminder.findFirst({ where: { id, userId } })
  if (!reminder) throw notFound('Reminder')
  return reminder
}

const DUPLICATE_REMINDER_WINDOW_MS = 5 * 60_000

export async function findDuplicateReminder(client, userId, title, scheduledAt) {
  const targetMs = new Date(scheduledAt).getTime()
  if (!Number.isFinite(targetMs) || !client?.reminder?.findMany) return null
  const windowStart = new Date(targetMs - DUPLICATE_REMINDER_WINDOW_MS)
  const windowEnd = new Date(targetMs + DUPLICATE_REMINDER_WINDOW_MS)
  const candidates = await client.reminder.findMany({
    where: {
      userId,
      enabled: true,
      scheduledAt: { gte: windowStart, lte: windowEnd },
    },
    take: 25,
  })
  const needle = String(title || '').trim().toLowerCase()
  return (Array.isArray(candidates) ? candidates : []).find(
    (item) => String(item?.title || '').trim().toLowerCase() === needle,
  ) || null
}

export async function createReminder(userId, input) {
  const data = reminderData(input)
  validateFuture(data)
  return getPrisma().$transaction(async (tx) => {
    const duplicate = await findDuplicateReminder(tx, userId, data.title, data.scheduledAt)
    if (duplicate) {
      throw new ApiError(409, 'A matching active reminder already exists for this time window.')
    }
    const reminder = await tx.reminder.create({ data: { ...data, userId } })
    await recordActivity(tx, { userId, type: 'REMINDER_CREATED', entityId: reminder.id, title: reminder.title })
    return reminder
  })
}

export async function updateReminder(userId, id, input) {
  const current = await getReminder(userId, id)
  const data = reminderData(input)
  validateFuture(data, current)
  const result = await getPrisma().reminder.updateMany({ where: { id, userId }, data })
  if (!result.count) throw notFound('Reminder')
  return getReminder(userId, id)
}

export function toggleReminder(userId, id, enabled) {
  return updateReminder(userId, id, { enabled })
}

export async function deleteReminder(userId, id) {
  const result = await getPrisma().reminder.deleteMany({ where: { id, userId } })
  if (!result.count) throw notFound('Reminder')
}
