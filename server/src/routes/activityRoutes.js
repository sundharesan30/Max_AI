import { Router } from 'express'
import * as controller from '../controllers/activityController.js'
import { authenticate } from '../middleware/authenticate.js'
import { validate } from '../middleware/validate.js'
import {
  calendarActivityParamsSchema,
  calendarActivityQuerySchema,
  createCalendarActivitySchema,
} from '../validators/activitySchemas.js'

const router = Router()
router.use(authenticate)
router.get('/', validate({ query: calendarActivityQuerySchema }), controller.list)
router.post('/', validate({ body: createCalendarActivitySchema }), controller.create)
router.delete('/:id', validate({ params: calendarActivityParamsSchema }), controller.remove)
export default router
