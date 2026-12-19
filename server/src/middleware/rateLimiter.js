import { rateLimit } from 'express-rate-limit'

const response = { success: false, code: 'RATE_LIMITED', message: 'Too many requests. Please try again later.', errors: [] }

export const generalLimiter = rateLimit({ windowMs: 60_000, limit: 240, standardHeaders: 'draft-8', legacyHeaders: false, message: response })
export const authLimiter = rateLimit({ windowMs: 15 * 60_000, limit: 20, standardHeaders: 'draft-8', legacyHeaders: false, message: response })
export const assistantLimiter = rateLimit({
  windowMs: 60_000,
  limit: 30,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  message: { success: false, code: 'RATE_LIMITED', message: 'Assistant chat rate limit reached. Please pause briefly before sending again.', errors: [] },
})
export const assistantVoiceLimiter = rateLimit({
  windowMs: 60_000,
  limit: 60,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  message: { success: false, code: 'RATE_LIMITED', message: 'Voice request limit reached. Please wait a few seconds before speaking again.', errors: [] },
})
export const assistantDocumentLimiter = rateLimit({
  windowMs: 60_000,
  limit: 40,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  message: { success: false, code: 'RATE_LIMITED', message: 'Document processing rate limit reached. Please try again shortly.', errors: [] },
})
export const assistantActionLimiter = rateLimit({
  windowMs: 60_000,
  limit: 90,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  message: { success: false, code: 'RATE_LIMITED', message: 'Action confirmation limit reached. Please try again shortly.', errors: [] },
})
