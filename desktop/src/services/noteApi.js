import apiClient from './apiClient.js'
import { noteFromApi, noteToApi } from './apiMappers.js'

export const noteApi = {
  async getAll(params = {}) { const result = await apiClient.get('/notes', { params }); return result.items.map(noteFromApi) },
  async create(note) { return noteFromApi(await apiClient.post('/notes', noteToApi(note))) },
  async update(id, note) { return noteFromApi(await apiClient.patch(`/notes/${encodeURIComponent(id)}`, noteToApi(note))) },
  remove: (id) => apiClient.delete(`/notes/${encodeURIComponent(id)}`),
  async pin(id, pinned) { return noteFromApi(await apiClient.patch(`/notes/${encodeURIComponent(id)}/pin`, { pinned })) },
}
