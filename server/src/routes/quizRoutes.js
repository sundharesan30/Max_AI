import { Router } from 'express'
import { authenticate } from '../middleware/authenticate.js'
import { validate } from '../middleware/validate.js'
import { assistantLimiter } from '../middleware/rateLimiter.js'
import * as controller from '../controllers/quizController.js'
import {
  generateQuizSchema,
  recordAnswerSchema,
  quizQuerySchema,
  quizParamsSchema,
} from '../validators/quizSchemas.js'

const router = Router()

router.use(authenticate)

router.post('/generate', assistantLimiter, validate({ body: generateQuizSchema }), controller.generate)
router.get('/', validate({ query: quizQuerySchema }), controller.list)
router.get('/:id', validate({ params: quizParamsSchema }), controller.get)
router.post('/:id/start', validate({ params: quizParamsSchema }), controller.start)
router.post('/:id/answers', validate({ params: quizParamsSchema, body: recordAnswerSchema }), controller.saveAnswer)
router.post('/:id/submit', validate({ params: quizParamsSchema }), controller.submit)
router.get('/:id/results', validate({ params: quizParamsSchema }), controller.getResults)
router.post('/:id/regenerate', assistantLimiter, validate({ params: quizParamsSchema }), controller.regenerate)
router.delete('/:id', validate({ params: quizParamsSchema }), controller.remove)

export default router
