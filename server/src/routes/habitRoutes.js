import { Router } from 'express'
import * as controller from '../controllers/habitController.js'
import { authenticate } from '../middleware/authenticate.js'
import { validate } from '../middleware/validate.js'
import { createHabitSchema, habitCompletionParamsSchema, habitCompletionSchema, habitParamsSchema, updateHabitSchema } from '../validators/habitSchemas.js'

const router = Router()
router.use(authenticate)
router.get('/', controller.list)
router.post('/', validate({ body: createHabitSchema }), controller.create)
router.patch('/:id', validate({ params: habitParamsSchema, body: updateHabitSchema }), controller.update)
router.delete('/:id', validate({ params: habitParamsSchema }), controller.remove)
router.post('/:id/completions', validate({ params: habitParamsSchema, body: habitCompletionSchema }), controller.complete)
router.delete('/:id/completions/:date', validate({ params: habitCompletionParamsSchema }), controller.undo)
export default router
