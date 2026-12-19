import { Router } from 'express'
import * as controller from '../controllers/reminderController.js'
import { authenticate } from '../middleware/authenticate.js'
import { validate } from '../middleware/validate.js'
import { createReminderSchema, reminderParamsSchema, reminderQuerySchema, toggleReminderSchema, updateReminderSchema } from '../validators/reminderSchemas.js'

const router = Router()
router.use(authenticate)
router.get('/', validate({ query: reminderQuerySchema }), controller.list)
router.post('/', validate({ body: createReminderSchema }), controller.create)
router.patch('/:id', validate({ params: reminderParamsSchema, body: updateReminderSchema }), controller.update)
router.patch('/:id/toggle', validate({ params: reminderParamsSchema, body: toggleReminderSchema }), controller.toggle)
router.delete('/:id', validate({ params: reminderParamsSchema }), controller.remove)
export default router
