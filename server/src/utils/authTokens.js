import jwt from 'jsonwebtoken'
import { getEnv } from '../config/env.js'

export function createAccessToken(userId) {
  const env = getEnv()
  return jwt.sign({ userId }, env.JWT_SECRET, { expiresIn: env.JWT_EXPIRES_IN, issuer: 'mymate-api', audience: 'mymate-desktop' })
}

export function verifyAccessToken(token) {
  const env = getEnv()
  return jwt.verify(token, env.JWT_SECRET, { issuer: 'mymate-api', audience: 'mymate-desktop' })
}
