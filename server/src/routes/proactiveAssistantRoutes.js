import { Router } from 'express'
import { authenticate } from '../middleware/authenticate.js'
import { validate } from '../middleware/validate.js'
import * as controller from '../controllers/proactiveAssistantController.js'
import { briefingQuerySchema, createProactiveJobSchema, proactiveJobParamsSchema, updateProactiveJobSchema } from '../validators/proactiveAssistantSchemas.js'

const router = Router()
router.use(authenticate)
router.get('/jobs', controller.jobs)
router.post('/jobs', validate({ body: createProactiveJobSchema }), controller.createJob)
router.patch('/jobs/:id', validate({ params: proactiveJobParamsSchema, body: updateProactiveJobSchema }), controller.updateJob)
router.post('/jobs/:id/cancel', validate({ params: proactiveJobParamsSchema }), controller.cancelJob)
router.post('/recover', controller.recover)
router.get('/briefing', validate({ query: briefingQuerySchema }), controller.briefing)
export default router
