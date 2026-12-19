import { Router } from 'express'
import * as controller from '../controllers/analysisController.js'
import { authenticate } from '../middleware/authenticate.js'
import { validate } from '../middleware/validate.js'
import { analysisQuerySchema, askAnalysisSchema } from '../validators/academicSchemas.js'

const router = Router()
router.use(authenticate)

router.get('/overview', validate({ query: analysisQuerySchema }), controller.getOverview)
router.post('/generate', validate({ body: analysisQuerySchema }), controller.generateAIReport)
router.post('/ask', validate({ body: askAnalysisSchema }), controller.askAI)

export default router
