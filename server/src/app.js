import cors from 'cors'
import express from 'express'
import helmet from 'helmet'
import morgan from 'morgan'
import { getPrisma } from './config/database.js'
import { getEnv } from './config/env.js'
import { errorHandler } from './middleware/errorHandler.js'
import { generalLimiter } from './middleware/rateLimiter.js'
import { requestId } from './middleware/requestId.js'
import { routeNotFound } from './middleware/notFound.js'
import assistantRoutes from './routes/assistantRoutes.js'
import authRoutes from './routes/authRoutes.js'
import habitRoutes from './routes/habitRoutes.js'
import noteRoutes from './routes/noteRoutes.js'
import reminderRoutes from './routes/reminderRoutes.js'
import taskRoutes from './routes/taskRoutes.js'
import memoryRoutes from './routes/memoryRoutes.js'
import projectRoutes from './routes/projectRoutes.js'
import preferenceRoutes from './routes/preferenceRoutes.js'
import connectorRoutes from './routes/connectorRoutes.js'
import agentRoutes from './routes/agentRoutes.js'
import activityRoutes from './routes/activityRoutes.js'
import artifactRoutes from './routes/artifactRoutes.js'
import shareRoutes from './routes/shareRoutes.js'
import proactiveAssistantRoutes from './routes/proactiveAssistantRoutes.js'
import { mountLegacyAcademicRoutes } from './routes/legacyAcademicRouter.js'

export function createApp() {
  const env = getEnv()
  const allowedOrigins = env.CLIENT_ORIGIN.split(',').map((value) => value.trim()).filter(Boolean)
  const app = express()
  app.disable('x-powered-by')
  app.use(requestId)
  app.use(helmet())
  app.use(cors({
    origin(origin, callback) {
      if (!origin || allowedOrigins.includes(origin) || allowedOrigins.some((ao) => origin.startsWith(ao))) {
        callback(null, true)
      } else {
        callback(null, false)
      }
    },
    credentials: false,
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS']
  }))
  app.use(generalLimiter)
  if (env.NODE_ENV !== 'test') app.use(morgan(':method :url :status :response-time ms request-id=:res[x-request-id]'))

  const healthHandler = async (_req, res) => {
    try {
      await getPrisma().$queryRaw`SELECT 1`
      return res.status(200).json({
        success: true,
        ok: true,
        service: 'mymate-server',
        database: 'connected',
        timestamp: new Date().toISOString()
      })
    } catch (error) {
      return res.status(503).json({
        success: false,
        ok: false,
        service: 'mymate-server',
        database: 'disconnected',
        error: error?.message || 'Database connection failure',
        timestamp: new Date().toISOString()
      })
    }
  }

  app.get('/api/health', healthHandler)
  app.get('/health', healthHandler)

  app.use('/api/assistant', assistantRoutes)
  app.use(express.json({ limit: '36mb', strict: true }))
  app.use('/api/auth', authRoutes)
  app.use('/api/tasks', taskRoutes)
  app.use('/api/notes', noteRoutes)
  app.use('/api/habits', habitRoutes)
  app.use('/api/reminders', reminderRoutes)
  app.use('/api/activities', activityRoutes)
  app.use('/api/memories', memoryRoutes)
  app.use('/api/projects', projectRoutes)
  app.use('/api/preferences', preferenceRoutes)
  app.use('/api/connectors', connectorRoutes)
  app.use('/api/agent', agentRoutes)
  app.use('/api/artifacts', artifactRoutes)
  app.use('/api/shares', shareRoutes)
  app.use('/api/proactive', proactiveAssistantRoutes)

  // Legacy academic compatibility routes isolated behind feature flag (default enabled)
  mountLegacyAcademicRoutes(app, { enabled: env.ENABLE_LEGACY_ACADEMIC_ROUTES !== 'false' })

  app.use(routeNotFound)
  app.use(errorHandler)
  return app
}
