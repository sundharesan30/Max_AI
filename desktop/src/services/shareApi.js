import apiClient from './apiClient.js'

export const shareApi = {
  list: () => apiClient.get('/shares'),
  create: (payload) => apiClient.post('/shares', payload),
  revoke: (id) => apiClient.post(`/shares/${id}/revoke`),
  remove: (id) => apiClient.delete(`/shares/${id}`),
  getPublic: (token) => apiClient.get(`/shares/public/${encodeURIComponent(token)}`),
}
