import apiClient from './apiClient.js'

export const imageStudioApi = {
  create: (request) => apiClient.post('/assistant/images', request, { timeout: 180_000 }),
}
