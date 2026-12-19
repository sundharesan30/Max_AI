import apiClient from './apiClient.js'

export const authApi = {
  register: (details) => apiClient.post('/auth/register', details),
  login: (credentials) => apiClient.post('/auth/login', credentials),
  me: () => apiClient.get('/auth/me'),
  logout: () => apiClient.post('/auth/logout'),
}
