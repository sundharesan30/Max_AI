import apiClient from './apiClient.js'
import { taskFromApi, taskToApi } from './apiMappers.js'

export const taskApi = {
  async getAll(params = {}) { const result = await apiClient.get('/tasks', { params }); return result.items.map(taskFromApi) },
  async create(task) { return taskFromApi(await apiClient.post('/tasks', taskToApi(task))) },
  async update(id, task) { return taskFromApi(await apiClient.patch(`/tasks/${encodeURIComponent(id)}`, taskToApi(task))) },
  remove: (id) => apiClient.delete(`/tasks/${encodeURIComponent(id)}`),
  async complete(id, completed) { return taskFromApi(await apiClient.patch(`/tasks/${encodeURIComponent(id)}/complete`, { completed })) },
}
