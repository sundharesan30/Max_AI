import { Router } from 'express'
import { z } from 'zod'
import { authenticate } from '../middleware/authenticate.js'
import { assistantLimiter } from '../middleware/rateLimiter.js'
import { validate } from '../middleware/validate.js'
import { verifyAccessToken } from '../utils/authTokens.js'
import {
  createShareSnapshot,
  deleteUserShare,
  listUserShares,
  renderPublicShareHtml,
  resolvePublicShare,
  revokeUserShare,
} from '../services/shareService.js'
import { ok } from '../utils/responses.js'

const createShareSchema = z.object({
  resourceType: z.enum(['CONVERSATION', 'MESSAGE', 'DOCUMENT', 'PROJECT_OUTPUT']),
  resourceId: z.string().trim().min(1).max(120).nullable().optional(),
  title: z.string().trim().min(1).max(180).optional(),
  content: z.string().max(40_000).optional(),
  metadata: z.record(z.string(), z.unknown()).optional(),
  accessMode: z.enum(['READ_ONLY_LINK', 'AUTHENTICATED_READ_ONLY']).default('READ_ONLY_LINK'),
  expiresInHours: z.number().int().min(1).max(24 * 365).nullable().optional().default(null),
}).strict()

const shareIdParamsSchema = z.object({
  id: z.string().trim().min(1).max(120),
}).strict()

const shareTokenParamsSchema = z.object({
  token: z.string().trim().min(8).max(120),
}).strict()

function optionalViewerId(req) {
  const header = req.headers.authorization
  if (!header || !header.startsWith('Bearer ')) return null
  try {
    const payload = verifyAccessToken(header.slice(7))
    return payload?.sub || null
  } catch {
    return null
  }
}

function requestOriginFrom(req) {
  const host = req.get('host')
  if (!host) return ''
  return `${req.protocol || 'http'}://${host}`
}

const router = Router()

router.get('/public/:token', validate({ params: shareTokenParamsSchema }), async (req, res) => {
  const share = await resolvePublicShare(req.validated.params.token, { viewerUserId: optionalViewerId(req) })
  return ok(res, share)
})

router.get('/public/:token/view', validate({ params: shareTokenParamsSchema }), async (req, res) => {
  const share = await resolvePublicShare(req.validated.params.token, { viewerUserId: optionalViewerId(req) })
  res.setHeader('Content-Security-Policy', "default-src 'none'; style-src 'unsafe-inline'")
  res.type('text/html; charset=utf-8').send(renderPublicShareHtml(share))
})

router.use(authenticate)
router.get('/', async (req, res) => ok(res, await listUserShares(req.user.id, requestOriginFrom(req))))
router.post('/', assistantLimiter, validate({ body: createShareSchema }), async (req, res) => {
  return ok(res, await createShareSnapshot(req.user.id, req.validated.body, requestOriginFrom(req)), 201)
})
router.post('/:id/revoke', validate({ params: shareIdParamsSchema }), async (req, res) => {
  return ok(res, await revokeUserShare(req.user.id, req.validated.params.id))
})
router.delete('/:id', validate({ params: shareIdParamsSchema }), async (req, res) => {
  return ok(res, await deleteUserShare(req.user.id, req.validated.params.id))
})

export default router
