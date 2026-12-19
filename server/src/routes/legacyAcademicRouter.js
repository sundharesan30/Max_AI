import academicRoutes from './academicRoutes.js'
import adaptiveRoutes from './adaptiveRoutes.js'
import analysisRoutes from './analysisRoutes.js'
import dashboardRoutes from './dashboardRoutes.js'
import quizRoutes from './quizRoutes.js'
import studyPlanRoutes from './studyPlanRoutes.js'

export const LEGACY_ACADEMIC_ROUTE_PREFIXES = Object.freeze([
  '/api/academic',
  '/api/analysis',
  '/api/study-plans',
  '/api/adaptive-learning',
  '/api/quizzes',
  '/api/dashboard',
  '/api/progress',
])

function legacyCompatibilityHeader(_req, res, next) {
  res.setHeader('X-MAX-Route-Status', 'legacy-compatibility')
  next()
}

/**
 * Mounts legacy academic/student routes in a dedicated isolation boundary.
 * Enabled by default to preserve backwards API & PostgreSQL compatibility;
 * set ENABLE_LEGACY_ACADEMIC_ROUTES=false to disable cleanly without schema changes.
 */
export function mountLegacyAcademicRoutes(app, { enabled = true } = {}) {
  if (!enabled) return false

  app.use('/api/academic', legacyCompatibilityHeader, academicRoutes)
  app.use('/api/analysis', legacyCompatibilityHeader, analysisRoutes)
  app.use('/api/study-plans', legacyCompatibilityHeader, studyPlanRoutes)
  app.use('/api/adaptive-learning', legacyCompatibilityHeader, adaptiveRoutes)
  app.use('/api/quizzes', legacyCompatibilityHeader, quizRoutes)
  app.use(['/api/dashboard', '/api/progress'], legacyCompatibilityHeader)
  app.use('/api', dashboardRoutes)
  return true
}
