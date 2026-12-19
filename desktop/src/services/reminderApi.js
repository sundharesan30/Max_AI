import apiClient from './apiClient.js'
import { reminderFromApi, reminderToApi } from './apiMappers.js'

export const reminderApi = {
  async getAll(params = {}) { const result = await apiClient.get('/reminders', { params }); return result.items.map(reminderFromApi) },
  async create(reminder) { return reminderFromApi(await apiClient.post('/reminders', reminderToApi(reminder))) },
  async update(id, reminder) { return reminderFromApi(await apiClient.patch(`/reminders/${encodeURIComponent(id)}`, reminderToApi(reminder))) },
  remove: (id) => apiClient.delete(`/reminders/${encodeURIComponent(id)}`),
  async toggle(id, enabled) { return reminderFromApi(await apiClient.patch(`/reminders/${encodeURIComponent(id)}/toggle`, { enabled })) },
}
