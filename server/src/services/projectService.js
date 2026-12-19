import { getPrisma } from '../config/database.js'
import { notFound } from '../utils/apiError.js'

export async function listProjects(userId, query = {}) {
  const prisma = getPrisma()
  const where = { userId }
  if (query.status) where.status = query.status
  if (query.search) {
    where.OR = [
      { name: { contains: query.search, mode: 'insensitive' } },
      { description: { contains: query.search, mode: 'insensitive' } },
    ]
  }
  const page = Math.max(1, Number(query.page) || 1)
  const limit = Math.min(100, Math.max(1, Number(query.limit) || 50))
  const skip = (page - 1) * limit

  const [items, total] = await Promise.all([
    prisma.project.findMany({
      where,
      orderBy: [{ status: 'asc' }, { updatedAt: 'desc' }],
      skip,
      take: limit,
      include: {
        tasks: { select: { id: true, completed: true } },
        _count: {
          select: {
            conversations: true,
            documents: true,
            tasks: true,
            notes: true,
          },
        },
      },
    }),
    prisma.project.count({ where }),
  ])

  const formatted = items.map(({ tasks, _count, ...project }) => {
    const completedTasks = tasks.filter((t) => t.completed).length
    const totalTasks = tasks.length
    const progress = totalTasks ? Math.round((completedTasks / totalTasks) * 100) : 0
    return {
      ...project,
      counts: _count,
      completedTasks,
      totalTasks,
      progress,
    }
  })

  return { items: formatted, page, limit, total }
}

export async function getProject(userId, id) {
  const project = await getPrisma().project.findFirst({
    where: { id, userId },
    include: {
      conversations: {
        orderBy: { updatedAt: 'desc' },
        take: 25,
        select: { id: true, title: true, updatedAt: true, _count: { select: { messages: true } } },
      },
      documents: {
        orderBy: { createdAt: 'desc' },
        select: { id: true, name: true, mimeType: true, byteSize: true, characterCount: true, createdAt: true },
      },
      tasks: {
        orderBy: [{ completed: 'asc' }, { dueDate: 'asc' }, { createdAt: 'desc' }],
      },
      notes: {
        orderBy: [{ pinned: 'desc' }, { updatedAt: 'desc' }],
      },
      memories: {
        orderBy: [{ pinned: 'desc' }, { importance: 'desc' }],
      },
    },
  })
  if (!project) throw notFound('Project')

  const completedTasks = project.tasks.filter((t) => t.completed).length
  const totalTasks = project.tasks.length
  return {
    ...project,
    completedTasks,
    totalTasks,
    progress: totalTasks ? Math.round((completedTasks / totalTasks) * 100) : 0,
  }
}

export async function createProject(userId, input) {
  return getPrisma().project.create({
    data: {
      ...input,
      userId,
    },
  })
}

export async function updateProject(userId, id, input) {
  const prisma = getPrisma()
  const changed = await prisma.project.updateMany({
    where: { id, userId },
    data: input,
  })
  if (!changed.count) throw notFound('Project')
  return getProject(userId, id)
}

export async function deleteProject(userId, id) {
  const deleted = await getPrisma().project.deleteMany({
    where: { id, userId },
  })
  if (!deleted.count) throw notFound('Project')
  return { deleted: true }
}
