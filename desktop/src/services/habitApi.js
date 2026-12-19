import apiClient from './apiClient.js'
import { habitFromApi, habitToApi } from './apiMappers.js'

export const habitApi = {
  async getAll() { return (await apiClient.get('/habits')).map(habitFromApi) },
  async create(habit) { return habitFromApi(await apiClient.post('/habits', habitToApi(habit))) },
  async update(id, habit) { return habitFromApi(await apiClient.patch(`/habits/${encodeURIComponent(id)}`, habitToApi(habit))) },
  remove: (id) => apiClient.delete(`/habits/${encodeURIComponent(id)}`),
  complete: (id, date) => apiClient.post(`/habits/${encodeURIComponent(id)}/completions`, { date }),
  undo: (id, date) => apiClient.delete(`/habits/${encodeURIComponent(id)}/completions/${encodeURIComponent(date)}`),
}
