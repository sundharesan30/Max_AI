import { verifyAccessToken } from '../utils/authTokens.js'

export function authenticate(req, res, next) {
  if (req.method === 'OPTIONS') return next()
  const authorization = req.headers.authorization
  if (!authorization?.startsWith('Bearer ')) {
    return res.status(401).json({ success: false, message: 'Authentication required', errors: [] })
  }
  try {
    const payload = verifyAccessToken(authorization.slice(7))
    if (!payload?.userId || typeof payload.userId !== 'string') throw new Error('Missing subject')
    req.user = { id: payload.userId }
    return next()
  } catch {
    return res.status(401).json({ success: false, message: 'Invalid or expired token', errors: [] })
  }
}
