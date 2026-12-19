export class ApiError extends Error {
  constructor(status, message, errors = []) {
    super(message)
    this.name = 'ApiError'
    this.status = status
    this.errors = errors
  }
}

export function notFound(resource = 'Resource') {
  return new ApiError(404, `${resource} not found`)
}
