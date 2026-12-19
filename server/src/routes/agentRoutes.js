import { Router } from 'express'
import { authenticate } from '../middleware/authenticate.js'
import { validate } from '../middleware/validate.js'
import {
  auditQuerySchema,
  createAuditLogSchema,
  listAgentAudits,
  recordAgentAudit,
} from '../services/agentAuditService.js'
import { ok } from '../utils/responses.js'

const router = Router()
router.use(authenticate)

router.get('/audit', validate({ query: auditQuerySchema }), async (req, res) => {
  return ok(res, await listAgentAudits(req.user.id, req.validated.query))
})

router.post('/audit', validate({ body: createAuditLogSchema }), async (req, res) => {
  return ok(res, await recordAgentAudit(req.user.id, req.validated.body), 201)
})

export default router
