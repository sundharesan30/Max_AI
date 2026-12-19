import apiClient from './apiClient.js'

export const proactiveAssistantApi = {
  jobs: () => apiClient.get('/proactive/jobs'),
  createJob: (payload) => apiClient.post('/proactive/jobs', payload),
  updateJob: (id, payload) => apiClient.patch(`/proactive/jobs/${encodeURIComponent(id)}`, payload),
  cancelJob: (id) => apiClient.post(`/proactive/jobs/${encodeURIComponent(id)}/cancel`),
  recover: () => apiClient.post('/proactive/recover'),
  briefing: ({ weather = false, news = false } = {}) => apiClient.get('/proactive/briefing', { params: { weather, news } }),
}
