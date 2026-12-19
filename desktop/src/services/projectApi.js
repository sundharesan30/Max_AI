import apiClient from './apiClient.js'

export const projectApi = {
  async getAll(params = {}) {
    const result = await apiClient.get('/projects', { params })
    return result.items || []
  },
  get(id) {
    return apiClient.get(`/projects/${encodeURIComponent(id)}`)
  },
  create(input) {
    return apiClient.post('/projects', input)
  },
  update(id, input) {
    return apiClient.patch(`/projects/${encodeURIComponent(id)}`, input)
  },
  remove(id) {
    return apiClient.delete(`/projects/${encodeURIComponent(id)}`)
  },
}
