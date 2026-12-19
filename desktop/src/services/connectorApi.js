import apiClient from './apiClient.js'

export const connectorApi = {
  status() {
    return apiClient.get('/connectors/status')
  },
  authorize(provider) {
    return apiClient.post(`/connectors/${encodeURIComponent(provider)}/authorize`)
  },
  disconnect(provider) {
    return apiClient.delete(`/connectors/${encodeURIComponent(provider)}`)
  },
  listEmails(params = {}) {
    return apiClient.get('/connectors/email/messages', { params })
  },
  sendEmail(input) {
    return apiClient.post('/connectors/email/send', input)
  },
  listEvents(params = {}) {
    return apiClient.get('/connectors/calendar/events', { params })
  },
  createEvent(input) {
    return apiClient.post('/connectors/calendar/events', input)
  },
}
