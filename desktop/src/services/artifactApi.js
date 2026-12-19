import apiClient from './apiClient.js'

export const artifactApi = {
  generate: (payload) => apiClient.post('/artifacts/generate', payload, { timeout: 60_000 }),
}
