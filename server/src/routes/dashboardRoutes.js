import { Router } from 'express'
import { dashboard, progress } from '../controllers/dashboardController.js'
import { authenticate } from '../middleware/authenticate.js'
import { validate } from '../middleware/validate.js'
import { progressQuerySchema } from '../validators/dashboardSchemas.js'

const router = Router()
router.get('/dashboard', authenticate, dashboard)
router.get('/progress', authenticate, validate({ query: progressQuerySchema }), progress)
export default router
