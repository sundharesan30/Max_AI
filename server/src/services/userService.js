import { getPrisma } from '../config/database.js'
import { notFound } from '../utils/apiError.js'

export const safeUserSelect = { id: true, name: true, email: true, timeZone: true, createdAt: true, updatedAt: true }

export async function getUserProfile(userId) {
  const user = await getPrisma().user.findUnique({ where: { id: userId }, select: safeUserSelect })
  if (!user) throw notFound('User')
  return user
}
