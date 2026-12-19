import axios from 'axios'
import { clearAccessToken, getAccessToken } from './authTokenStore.js'

const apiClient = axios.create({
  baseURL: import.meta.env.VITE_API_BASE_URL || 'http://127.0.0.1:5000/api',
  timeout: 15_000,
  headers: { 'Content-Type': 'application/json' },
})

apiClient.interceptors.request.use((config) => {
  const token = getAccessToken()
  if (token) config.headers.Authorization = `Bearer ${token}`
  return config
})

function parseRetryAfterHeader(headers) {
  if (!headers) return null
  const raw = headers['retry-after'] ?? headers['Retry-After']
  if (raw === undefined || raw === null || raw === '') return null
  const seconds = Number(raw)
  return Number.isFinite(seconds) && seconds >= 0 ? seconds : null
}

apiClient.interceptors.response.use(
  (response) => response.data.data,
  async (error) => {
    if (axios.isCancel?.(error) || error?.code === 'ERR_CANCELED' || error?.name === 'AbortError') {
      const cancelError = new Error('Request cancelled.')
      cancelError.status = 0
      cancelError.code = 'REQUEST_CANCELLED'
      cancelError.aborted = true
      cancelError.offline = false
      cancelError.validationErrors = []
      throw cancelError
    }

    const status = error.response?.status || 0
    let message = error.response?.data?.message
    const validationErrors = error.response?.data?.errors || []
    const retryAfterSeconds = parseRetryAfterHeader(error.response?.headers)
    const requestId = error.response?.headers?.['x-request-id'] || error.response?.headers?.['X-Request-Id'] || ''
    let errCode = 'SERVER_ERROR'

    if (!error.response) {
      errCode = error.code === 'ECONNABORTED' ? 'TIMEOUT' : 'SERVER_UNREACHABLE'
      message = error.code === 'ECONNABORTED'
        ? 'The MAX server took too long to respond.'
        : 'Cannot connect to MAX server. Is the backend running on port 5000?'
    } else if (status === 401 || status === 403) {
      errCode = 'AUTHENTICATION_ERROR'
      message = message || 'Your session has expired. Please sign in again.'
      if (status === 401) await clearAccessToken()
    } else if (status === 429) {
      errCode = 'RATE_LIMITED'
      message = message || (retryAfterSeconds
        ? `Too many requests. Please try again in ${Math.ceil(retryAfterSeconds)}s.`
        : 'Too many requests. Please wait a moment and try again.')
    } else if (status === 408 || status === 504) {
      errCode = 'TIMEOUT'
      message = message || 'The request timed out. Please try again.'
    } else if (status === 400 || status === 422) {
      errCode = 'VALIDATION_ERROR'
      if (!message && validationErrors.length > 0) {
        message = `Validation failed: ${validationErrors.map((v) => v.message || v.field).join(', ')}`
      } else if (!message) {
        message = 'Invalid request parameters.'
      }
    } else if (status === 500 || status === 503) {
      if (message && (message.toLowerCase().includes('database') || message.toLowerCase().includes('prisma'))) {
        errCode = 'DATABASE_ERROR'
      } else {
        errCode = 'SERVER_ERROR'
      }
      message = message || 'A server error occurred. Please check backend logs.'
    } else {
      message = message || `HTTP error ${status}`
    }

    const apiError = new Error(message)
    apiError.status = status
    apiError.code = errCode
    apiError.validationErrors = validationErrors
    apiError.retryAfterSeconds = retryAfterSeconds
    apiError.requestId = requestId
    apiError.offline = !error.response
    throw apiError
  },
)

export default apiClient
