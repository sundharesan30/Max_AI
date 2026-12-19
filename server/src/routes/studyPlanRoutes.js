import { Router } from 'express'
import { authenticate } from '../middleware/authenticate.js'
import { validate } from '../middleware/validate.js'
import { assistantLimiter } from '../middleware/rateLimiter.js'
import * as controller from '../controllers/studyPlanController.js'
import {
  generateStudyPlanSchema,
  updateStudyPlanSchema,
  updateStudyPlanItemSchema,
  approveStudyPlanSchema,
  studyPlanQuerySchema,
  studyPlanParamsSchema,
  studyPlanItemParamsSchema,
} from '../validators/studyPlanSchemas.js'

const router = Router()

router.use(authenticate)

router.post('/generate', assistantLimiter, validate({ body: generateStudyPlanSchema }), controller.generate)
router.get('/', validate({ query: studyPlanQuerySchema }), controller.list)
router.get('/:id', validate({ params: studyPlanParamsSchema }), controller.get)
router.patch('/:id', validate({ params: studyPlanParamsSchema, body: updateStudyPlanSchema }), controller.update)
router.patch('/items/:itemId', validate({ params: studyPlanItemParamsSchema, body: updateStudyPlanItemSchema }), controller.updateItem)
router.post('/:id/approve', validate({ params: studyPlanParamsSchema, body: approveStudyPlanSchema }), controller.approve)
router.post('/:id/regenerate', assistantLimiter, validate({ params: studyPlanParamsSchema }), controller.regenerate)
router.delete('/:id', validate({ params: studyPlanParamsSchema }), controller.remove)

export default router
