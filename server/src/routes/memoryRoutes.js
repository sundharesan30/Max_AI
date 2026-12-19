import { Router } from 'express'
import * as controller from '../controllers/memoryController.js'
import { authenticate } from '../middleware/authenticate.js'
import { validate } from '../middleware/validate.js'
import {
  createMemorySchema,
  memoryParamsSchema,
  memoryQuerySchema,
  updateMemorySchema,
} from '../validators/memorySchemas.js'

const router = Router()

router.use(authenticate)

router.get('/', validate({ query: memoryQuerySchema }), controller.list)
router.delete('/', controller.clearAll)
router.get('/:id', validate({ params: memoryParamsSchema }), controller.get)
router.post('/', validate({ body: createMemorySchema }), controller.create)
router.patch('/:id', validate({ params: memoryParamsSchema, body: updateMemorySchema }), controller.update)
router.delete('/:id', validate({ params: memoryParamsSchema }), controller.remove)

export default router
