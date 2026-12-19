import { Router } from 'express'
import { authenticate } from '../middleware/authenticate.js'
import { validate } from '../middleware/validate.js'
import { assistantLimiter } from '../middleware/rateLimiter.js'
import * as controller from '../controllers/adaptiveController.js'
import {
  recordEventSchema,
  adaptiveTopicParamsSchema,
  adaptiveQuerySchema,
} from '../validators/adaptiveSchemas.js'

const router = Router()

router.use(authenticate)

router.get('/profile', controller.getProfile)
router.get('/topics', validate({ query: adaptiveQuerySchema }), controller.listTopics)
router.get('/topics/:topicId', validate({ params: adaptiveTopicParamsSchema }), controller.getTopic)
router.get('/recommendations', assistantLimiter, controller.getRecommendations)
router.post('/events', validate({ body: recordEventSchema }), controller.recordEvent)
router.post('/recalculate', controller.recalculate)

export default router
