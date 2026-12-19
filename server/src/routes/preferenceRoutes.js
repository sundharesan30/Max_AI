import { Router } from 'express'
import { authenticate } from '../middleware/authenticate.js'
import { validate } from '../middleware/validate.js'
import { updatePreferenceSchema } from '../validators/preferenceSchemas.js'
import * as service from '../services/preferenceService.js'
import { ok } from '../utils/responses.js'

const router = Router()
router.use(authenticate)

router.get('/', async (req, res) => {
  return ok(res, await service.getUserPreferences(req.user.id))
})

router.put('/', validate({ body: updatePreferenceSchema }), async (req, res) => {
  return ok(res, await service.updateUserPreferences(req.user.id, req.validated.body))
})

export default router
