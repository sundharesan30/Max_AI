import { ApiError } from '../utils/apiError.js'

export function errorHandler(error, req, res, _next) {
  let status = error instanceof ApiError ? error.status : 500
  let message = error instanceof ApiError ? error.message : 'An unexpected server error occurred'
  let errors = error instanceof ApiError ? error.errors : []

  if (error?.code === 'P2002') { status = 409; message = 'A record with these details already exists' }
  if (error?.code === 'P2025') { status = 404; message = 'Resource not found' }

  const log = { requestId: req.id, method: req.method, path: req.originalUrl, status, error: error?.name, message: error?.message }
  if (status >= 500) console.error(JSON.stringify(log))
  else if (process.env.NODE_ENV === 'development') console.warn(JSON.stringify(log))

  res.status(status).json({ success: false, message, errors, requestId: req.id })
}
