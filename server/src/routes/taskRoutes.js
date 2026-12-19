import { Router } from 'express'
import * as controller from '../controllers/taskController.js'
import { authenticate } from '../middleware/authenticate.js'
import { validate } from '../middleware/validate.js'
import { completeTaskSchema, createTaskSchema, taskParamsSchema, taskQuerySchema, updateTaskSchema } from '../validators/taskSchemas.js'

const router = Router()
router.use(authenticate)
router.get('/', validate({ query: taskQuerySchema }), controller.list)
router.get('/:id', validate({ params: taskParamsSchema }), controller.get)
router.post('/', validate({ body: createTaskSchema }), controller.create)
router.patch('/:id', validate({ params: taskParamsSchema, body: updateTaskSchema }), controller.update)
router.patch('/:id/complete', validate({ params: taskParamsSchema, body: completeTaskSchema }), controller.complete)
router.delete('/:id', validate({ params: taskParamsSchema }), controller.remove)
export default router
