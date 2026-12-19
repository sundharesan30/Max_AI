import apiClient from './apiClient.js'

export const activityApi = {
  getAll: async (params = {}) => {
    const res = await apiClient.get('/activities', { params })
    return res.items || []
  },
  create: (input) => apiClient.post('/activities', {
    title: String(input.title || '').trim(),
    date: input.date,
    time: input.time || '',
    details: String(input.details || '').trim(),
  }),
  remove: (id) => apiClient.delete(`/activities/${encodeURIComponent(id)}`),
}
