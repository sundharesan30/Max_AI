import apiClient from './apiClient.js'

export const agentApi = {
  async listAudit(params = {}) {
    const result = await apiClient.get('/agent/audit', { params })
    return result.items || []
  },
  recordAudit(entry) {
    return apiClient.post('/agent/audit', entry)
  },
}
