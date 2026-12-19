import { Router } from 'express'
import { z } from 'zod'
import { authenticate } from '../middleware/authenticate.js'
import { validate } from '../middleware/validate.js'
import {
  completeOAuthCallback,
  createAuthorizationUrl,
  createConnectedCalendarEvent,
  createConnectedEventSchema,
  disconnectAccount,
  getConnectorStatus,
  listConnectedCalendarEvents,
  listConnectedEmails,
  sendConnectedEmail,
  sendConnectedEmailSchema,
} from '../services/connectorService.js'
import { ok } from '../utils/responses.js'

const router = Router()

const providerParamsSchema = z.object({
  provider: z.enum(['google', 'microsoft', 'GOOGLE', 'MICROSOFT']),
})

router.get('/:provider/callback', validate({ params: providerParamsSchema }), async (req, res) => {
  const { code, state, error } = req.query
  if (error) {
    return res.status(400).send(`<html><body><h3>Connection cancelled</h3><p>${String(error).replace(/[<>&]/g, '')}</p><p>You may close this window and return to MAX.</p></body></html>`)
  }
  await completeOAuthCallback(req.validated.params.provider, {
    code: String(code || ''),
    state: String(state || ''),
  })
  return res.status(200).send('<html><body><h3>Connected to MAX</h3><p>Your account was securely authorized. You may close this tab and return to MAX.</p></body></html>')
})

router.use(authenticate)

router.get('/status', async (req, res) => {
  return ok(res, await getConnectorStatus(req.user.id))
})

router.post('/:provider/authorize', validate({ params: providerParamsSchema }), async (req, res) => {
  return ok(res, createAuthorizationUrl(req.user.id, req.validated.params.provider))
})

router.delete('/:provider', validate({ params: providerParamsSchema }), async (req, res) => {
  return ok(res, await disconnectAccount(req.user.id, req.validated.params.provider))
})

router.get('/email/messages', async (req, res) => {
  const q = typeof req.query.q === 'string' ? req.query.q : ''
  const provider = typeof req.query.provider === 'string' ? req.query.provider : null
  return ok(res, await listConnectedEmails(req.user.id, { query: q, provider }))
})

router.post('/email/send', validate({ body: sendConnectedEmailSchema }), async (req, res) => {
  return ok(res, await sendConnectedEmail(req.user.id, req.validated.body))
})

router.get('/calendar/events', async (req, res) => {
  const provider = typeof req.query.provider === 'string' ? req.query.provider : null
  return ok(res, await listConnectedCalendarEvents(req.user.id, { provider }))
})

router.post('/calendar/events', validate({ body: createConnectedEventSchema }), async (req, res) => {
  return ok(res, await createConnectedCalendarEvent(req.user.id, req.validated.body), 201)
})

export default router
