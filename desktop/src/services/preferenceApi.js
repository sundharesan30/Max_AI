import apiClient from './apiClient.js'

export const preferenceApi = {
  get() {
    return apiClient.get('/preferences')
  },
  update(patch) {
    return apiClient.put('/preferences', patch)
  },
}
