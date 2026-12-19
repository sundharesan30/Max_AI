import { getPrisma } from '../config/database.js'
import { notFound } from '../utils/apiError.js'

let tableVerified = false

async function ensureTableIfNeeded(prisma, fn) {
  try {
    return await fn()
  } catch (error) {
    if (!tableVerified && error?.code === 'P2021' && typeof prisma.$executeRawUnsafe === 'function') {
      await prisma.$executeRawUnsafe(`
        CREATE TABLE IF NOT EXISTS "CalendarActivity" (
          "id" TEXT NOT NULL,
          "title" VARCHAR(150) NOT NULL,
          "date" VARCHAR(20) NOT NULL,
          "time" VARCHAR(16),
          "details" VARCHAR(1000),
          "userId" TEXT NOT NULL,
          "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
          "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
          CONSTRAINT "CalendarActivity_pkey" PRIMARY KEY ("id"),
          CONSTRAINT "CalendarActivity_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE
        );
      `)
      await prisma.$executeRawUnsafe(
        'CREATE INDEX IF NOT EXISTS "CalendarActivity_userId_date_idx" ON "CalendarActivity"("userId", "date");',
      )
      tableVerified = true
      return await fn()
    }
    throw error
  }
}

export async function listCalendarActivities(userId, query = {}) {
  const prisma = getPrisma()
  const page = Number(query.page || 1)
  const limit = Number(query.limit || 100)
  const where = { userId }
  if (query.date) where.date = query.date
  const skip = (page - 1) * limit
  return ensureTableIfNeeded(prisma, async () => {
    const [items, total] = await Promise.all([
      prisma.calendarActivity.findMany({
        where,
        orderBy: [{ date: 'asc' }, { time: 'asc' }, { createdAt: 'desc' }],
        skip,
        take: limit,
      }),
      prisma.calendarActivity.count({ where }),
    ])
    return { items, page, limit, total }
  })
}

export async function createCalendarActivity(userId, input) {
  const prisma = getPrisma()
  return ensureTableIfNeeded(prisma, () => prisma.calendarActivity.create({
    data: {
      userId,
      title: input.title,
      date: input.date,
      time: input.time || null,
      details: input.details || null,
    },
  }))
}

export async function deleteCalendarActivity(userId, id) {
  const prisma = getPrisma()
  return ensureTableIfNeeded(prisma, async () => {
    const result = await prisma.calendarActivity.deleteMany({ where: { id, userId } })
    if (!result.count) throw notFound('Calendar activity')
  })
}
