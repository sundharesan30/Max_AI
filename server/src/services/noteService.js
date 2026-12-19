import { getPrisma } from '../config/database.js'
import { notFound } from '../utils/apiError.js'
import { recordActivity } from './activityService.js'

export async function listNotes(userId, query) {
  const where = { userId }
  if (query.category) where.category = { equals: query.category, mode: 'insensitive' }
  if (query.projectId) where.projectId = query.projectId
  if (query.search) where.OR = [{ title: { contains: query.search, mode: 'insensitive' } }, { content: { contains: query.search, mode: 'insensitive' } }]
  const skip = (query.page - 1) * query.limit
  const prisma = getPrisma()
  const [items, total] = await Promise.all([
    prisma.note.findMany({ where, orderBy: [{ pinned: 'desc' }, { updatedAt: 'desc' }], skip, take: query.limit }),
    prisma.note.count({ where }),
  ])
  return { items, page: query.page, limit: query.limit, total }
}

export async function getNote(userId, id) {
  const item = await getPrisma().note.findFirst({ where: { id, userId } })
  if (!item) throw notFound('Note')
  return item
}

export async function createNote(userId, input) {
  return getPrisma().$transaction(async (tx) => {
    if (input.projectId) {
      const proj = await tx.project.findFirst({ where: { id: input.projectId, userId }, select: { id: true } })
      if (!proj) throw notFound('Project')
    }
    const note = await tx.note.create({ data: { ...input, userId } })
    await recordActivity(tx, { userId, type: 'NOTE_CREATED', entityId: note.id, title: note.title })
    return note
  })
}

export async function updateNote(userId, id, input) {
  const prisma = getPrisma()
  if (input.projectId) {
    const proj = await prisma.project.findFirst({ where: { id: input.projectId, userId }, select: { id: true } })
    if (!proj) throw notFound('Project')
  }
  const changed = await prisma.note.updateMany({ where: { id, userId }, data: input })
  if (!changed.count) throw notFound('Note')
  return getNote(userId, id)
}

export async function setNotePin(userId, id, pinned) {
  return updateNote(userId, id, { pinned })
}

export async function deleteNote(userId, id) {
  const result = await getPrisma().note.deleteMany({ where: { id, userId } })
  if (!result.count) throw notFound('Note')
}
