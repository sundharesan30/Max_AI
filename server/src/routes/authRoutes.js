import { Router } from 'express'
import { login, logout, me, register } from '../controllers/authController.js'
import { authenticate } from '../middleware/authenticate.js'
import { authLimiter } from '../middleware/rateLimiter.js'
import { validate } from '../middleware/validate.js'
import { loginSchema, registerSchema } from '../validators/authSchemas.js'

const router = Router()
router.post('/register', authLimiter, validate({ body: registerSchema }), register)
router.post('/login', authLimiter, validate({ body: loginSchema }), login)
router.get('/me', authenticate, me)
router.post('/logout', authenticate, logout)
export default router
