import bcrypt from 'bcrypt'
import { getPrisma } from '../config/database.js'
import { ApiError } from '../utils/apiError.js'
import { createAccessToken } from '../utils/authTokens.js'
import { isValidTimeZone } from '../utils/timeZone.js'
import { safeUserSelect } from './userService.js'

const HASH_ROUNDS = 12

export async function registerUser(input) {
  if (!isValidTimeZone(input.timeZone)) throw new ApiError(400, 'Time zone is invalid', [{ field: 'body.timeZone', message: 'Use an IANA time zone such as Asia/Kolkata' }])
  const prisma = getPrisma()
  const exists = await prisma.user.findUnique({ where: { email: input.email }, select: { id: true } })
  if (exists) throw new ApiError(409, 'An account with this email already exists')
  const passwordHash = await bcrypt.hash(input.password, HASH_ROUNDS)
  const user = await prisma.user.create({ data: { name: input.name, email: input.email, passwordHash, timeZone: input.timeZone }, select: safeUserSelect })
  return { token: createAccessToken(user.id), user }
}

export async function loginUser(input) {
  const prisma = getPrisma()
  const found = await prisma.user.findUnique({ where: { email: input.email } })
  const valid = found ? await bcrypt.compare(input.password, found.passwordHash) : await bcrypt.compare(input.password, '$2b$12$v2DGZ2GxSNxYI86WtjyP0ufO7xJvAMgI7v7qTVeOH6oY4xjhaTuJa')
  if (!found || !valid) throw new ApiError(401, 'Invalid email or password')
  const { passwordHash: _passwordHash, ...user } = found
  return { token: createAccessToken(found.id), user }
}
