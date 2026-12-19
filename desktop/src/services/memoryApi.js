import apiClient from './apiClient.js'

export const memoryApi = {
  async getAll(params = {}) {
    const result = await apiClient.get('/memories', { params })
    return result.items || []
  },
  async get(id) {
    return apiClient.get(`/memories/${encodeURIComponent(id)}`)
  },
  async create(memory) {
    return apiClient.post('/memories', memory)
  },
  async update(id, memory) {
    return apiClient.patch(`/memories/${encodeURIComponent(id)}`, memory)
  },
  async remove(id) {
    return apiClient.delete(`/memories/${encodeURIComponent(id)}`)
  },
  async clearAll() {
    return apiClient.delete('/memories')
  },
}
