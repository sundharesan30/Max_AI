import { getPrisma } from '../config/database.js'
import { ApiError, notFound } from '../utils/apiError.js'
import { dateKeyInZone, dayRangeUtc } from '../utils/timeZone.js'
import { recordActivity } from './activityService.js'
import { getUserProfile } from './userService.js'

function taskData(input) {
  const data = { ...input }
  if ('dueDate' in data) data.dueDate = data.dueDate ? new Date(data.dueDate) : null
  return data
}

export async function listTasks(userId, query) {
  const user = await getUserProfile(userId)
  const where = { userId }
  if (query.status === 'pending') where.completed = false
  if (query.status === 'completed') where.completed = true
  if (query.priority) where.priority = query.priority
  if (query.category) where.category = { equals: query.category, mode: 'insensitive' }
  if (query.projectId) where.projectId = query.projectId
  if (query.search) where.OR = [{ title: { contains: query.search, mode: 'insensitive' } }, { description: { contains: query.search, mode: 'insensitive' } }]
  if (query.due) {
    const today = dateKeyInZone(new Date(), user.timeZone)
    const range = dayRangeUtc(today, user.timeZone)
    if (query.due === 'today') where.dueDate = { gte: range.start, lt: range.end }
    if (query.due === 'upcoming') where.dueDate = { gte: range.end }
    if (query.due === 'overdue') { where.dueDate = { lt: range.start }; where.completed = false }
  }
  const skip = (query.page - 1) * query.limit
  const prisma = getPrisma()
  const [items, total] = await Promise.all([
    prisma.task.findMany({ where, orderBy: [{ completed: 'asc' }, { dueDate: { sort: 'asc', nulls: 'last' } }, { createdAt: 'desc' }], skip, take: query.limit }),
    prisma.task.count({ where }),
  ])
  return { items, page: query.page, limit: query.limit, total }
}

export async function getTask(userId, id) {
  const task = await getPrisma().task.findFirst({ where: { id, userId } })
  if (!task) throw notFound('Task')
  return task
}

export async function createTask(userId, input) {
  return getPrisma().$transaction(async (tx) => {
    if (input.projectId) {
      const proj = await tx.project.findFirst({ where: { id: input.projectId, userId }, select: { id: true } })
      if (!proj) throw notFound('Project')
    }
    const task = await tx.task.create({ data: { ...taskData(input), userId } })
    await recordActivity(tx, { userId, type: 'TASK_CREATED', entityId: task.id, title: task.title })
    return task
  })
}

export async function updateTask(userId, id, input) {
  const prisma = getPrisma()
  if (input.projectId) {
    const proj = await prisma.project.findFirst({ where: { id: input.projectId, userId }, select: { id: true } })
    if (!proj) throw notFound('Project')
  }
  const changed = await prisma.task.updateMany({ where: { id, userId }, data: taskData(input) })
  if (!changed.count) throw notFound('Task')
  return getTask(userId, id)
}

export async function setTaskComplete(userId, id, completed) {
  return getPrisma().$transaction(async (tx) => {
    const existing = await tx.task.findFirst({ where: { id, userId } })
    if (!existing) throw notFound('Task')
    if (existing.completed === completed) return existing
    const task = await tx.task.update({ where: { id }, data: { completed, completedAt: completed ? new Date() : null } })
    if (completed) await recordActivity(tx, { userId, type: 'TASK_COMPLETED', entityId: task.id, title: task.title })
    return task
  })
}

export async function deleteTask(userId, id) {
  const result = await getPrisma().task.deleteMany({ where: { id, userId } })
  if (!result.count) throw notFound('Task')
}
