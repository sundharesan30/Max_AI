import apiClient from './apiClient.js'
import { clearAccessToken, getAccessToken } from './authTokenStore.js'
import { serializeAssistantAttachment } from '../utils/assistantAttachments.js'

function parseSseFrames(buffer) {
  const normalized = buffer.replace(/\r\n/g, '\n')
  const parts = normalized.split('\n\n')
  const incomplete = parts.pop() ?? ''
  const events = []
  for (const frame of parts) {
    if (!frame.trim()) continue
    let eventName = 'message'
    const dataLines = []
    for (const line of frame.split('\n')) {
      if (line.startsWith('event:')) eventName = line.slice(6).trim()
      else if (line.startsWith('data:')) dataLines.push(line.slice(5).trim())
    }
    if (!dataLines.length) continue
    try {
      events.push({ event: eventName, data: JSON.parse(dataLines.join('\n')) })
    } catch {
      // Ignore malformed SSE event data
    }
  }
  return { events, rest: incomplete }
}

export const assistantApi = {
  send: (message, conversationId = null, attachments = [], selection = {}, documentIds = [], options = {}) => apiClient.post(
    '/assistant/message',
    {
      message,
      conversationId,
      projectId: selection.projectId || null,
      attachments: (attachments || []).map(serializeAssistantAttachment),
      documentIds,
      ...(Array.isArray(selection.toolObservations) && selection.toolObservations.length
        ? { toolObservations: selection.toolObservations }
        : {}),
      ...(Array.isArray(selection.executedActionFingerprints) && selection.executedActionFingerprints.length
        ? { executedActionFingerprints: selection.executedActionFingerprints }
        : {}),
      ...(selection.maxToolSteps ? { maxToolSteps: selection.maxToolSteps } : {}),
      provider: selection.provider || 'auto',
      model: selection.model || null,
      mode: selection.mode || 'standard',
      practiceTopic: selection.practiceTopic || null,
      practiceLevel: selection.practiceLevel || null,
      studyContext: selection.studyContext || null,
      spokenMode: Boolean(selection.spokenMode),
      location: selection.location || null,
    },
    { timeout: attachments.length ? 180_000 : 45_000, signal: options.signal },
  ),
  stream: async (message, conversationId = null, attachments = [], selection = {}, documentIds = [], options = {}) => {
    if (typeof globalThis.fetch !== 'function') {
      return assistantApi.send(message, conversationId, attachments, selection, documentIds, options)
    }
    const baseURL = String(apiClient.defaults?.baseURL || 'http://127.0.0.1:5000/api').replace(/\/+$/, '')
    const token = await getAccessToken()
    const headers = { 'Content-Type': 'application/json' }
    if (token) headers.Authorization = `Bearer ${token}`

    let response
    try {
      response = await globalThis.fetch(`${baseURL}/assistant/message/stream`, {
        method: 'POST',
        headers,
        body: JSON.stringify({
          message,
          conversationId,
          projectId: selection.projectId || null,
          attachments: (attachments || []).map(serializeAssistantAttachment),
          documentIds,
          ...(Array.isArray(selection.toolObservations) && selection.toolObservations.length
            ? { toolObservations: selection.toolObservations }
            : {}),
          ...(Array.isArray(selection.executedActionFingerprints) && selection.executedActionFingerprints.length
            ? { executedActionFingerprints: selection.executedActionFingerprints }
            : {}),
          ...(selection.maxToolSteps ? { maxToolSteps: selection.maxToolSteps } : {}),
          provider: selection.provider || 'auto',
          model: selection.model || null,
          mode: selection.mode || 'standard',
          practiceTopic: selection.practiceTopic || null,
          practiceLevel: selection.practiceLevel || null,
          studyContext: selection.studyContext || null,
          spokenMode: Boolean(selection.spokenMode),
          location: selection.location || null,
        }),
        signal: options.signal,
      })
    } catch (networkErr) {
      if (networkErr?.name === 'AbortError' || options.signal?.aborted) {
        const cancelError = new Error('Request cancelled.')
        cancelError.status = 0
        cancelError.code = 'REQUEST_CANCELLED'
        cancelError.aborted = true
        throw cancelError
      }
      const offlineError = new Error('Cannot connect to MAX server. Is the backend running on port 5000?')
      offlineError.status = 0
      offlineError.offline = true
      throw offlineError
    }

    if (!response.ok) {
      if (response.status === 404 || !response.body?.getReader) {
        return assistantApi.send(message, conversationId, attachments, selection, documentIds, options)
      }
      const errJson = await response.json().catch(() => null)
      if (response.status === 401) await clearAccessToken()
      const err = new Error(errJson?.message || `HTTP error ${response.status}`)
      err.status = response.status
      err.offline = false
      throw err
    }

    if (!response.body?.getReader) {
      return assistantApi.send(message, conversationId, attachments, selection, documentIds, options)
    }

    const reader = response.body.getReader()
    const decoder = new TextDecoder()
    let buffer = ''
    let finalResult = null
    while (true) {
      const { done, value } = await reader.read()
      if (done) break
      buffer += decoder.decode(value, { stream: true })
      const parsed = parseSseFrames(buffer)
      buffer = parsed.rest
      for (const evt of parsed.events) {
        if (evt.event === 'delta' && evt.data?.text) {
          options.onDelta?.(evt.data.text)
        } else if (evt.event === 'done') {
          finalResult = evt.data
        } else if (evt.event === 'error') {
          const streamErr = new Error(evt.data?.message || 'Streaming request failed')
          streamErr.status = evt.data?.status || 500
          throw streamErr
        }
      }
    }
    if (!finalResult) {
      throw new Error('The response stream ended unexpectedly.')
    }
    return finalResult
  },
  transcribe: (audio, options = {}) => apiClient.post(
    '/assistant/transcribe',
    { audio },
    { timeout: 90_000, signal: options.signal },
  ),
  speak: (text, voice, { signal, timeoutMs = 20_000 } = {}) => apiClient.post(
    '/assistant/speech',
    { text, voice },
    { timeout: timeoutMs, signal },
  ),
  generateImage: (prompt, style = 'natural', size = '1024x1024', editMode = false, sourceImage = null) => apiClient.post(
    '/assistant/images',
    { prompt, style, size, editMode, sourceImage },
    { timeout: 120_000 },
  ),
  confirm: (actionId, options = {}) => apiClient.post(
    `/assistant/actions/${actionId}/confirm`,
    options?.silent ? { silent: true } : undefined,
  ),
  cancel: (actionId) => apiClient.post(`/assistant/actions/${actionId}/cancel`),
  status: ({ refresh = false } = {}) => apiClient.get('/assistant/status', { params: refresh ? { refresh: '1' } : undefined }),
  refreshModels: () => apiClient.post('/assistant/models/refresh'),
  diagnostics: () => apiClient.get('/assistant/diagnostics'),
  conversations: (projectId = null) => apiClient.get('/assistant/conversations', { params: projectId ? { projectId } : undefined }),
  conversation: (id) => apiClient.get(`/assistant/conversations/${id}`),
  removeConversation: (id) => apiClient.delete(`/assistant/conversations/${id}`),
  bulkRemoveConversations: (ids) => apiClient.post('/assistant/conversations/bulk-delete', { ids }),
  clearConversations: () => apiClient.delete('/assistant/conversations'),
  exportConversation: (id, format = 'markdown') => apiClient.get(`/assistant/conversations/${encodeURIComponent(id)}/export`, { params: { format } }),
  exportAllConversations: (format = 'markdown') => apiClient.get('/assistant/conversations/export', { params: { format } }),
  documents: (projectId = null) => apiClient.get('/assistant/documents', { params: projectId ? { projectId } : undefined }),
  addDocument: (document, selection = {}) => apiClient.post('/assistant/documents', {
    document: serializeAssistantAttachment(document),
    projectId: selection.projectId || null,
    provider: selection.provider || 'auto',
    model: selection.model || null,
  }, { timeout: document?.pageImages?.length ? 10 * 60_000 : 120_000 }),
  assignDocumentProject: (id, projectId = null) => apiClient.patch(`/assistant/documents/${encodeURIComponent(id)}/project`, { projectId }),
  analyzeDocuments: (documentIds, mode = 'report', prompt = '') => apiClient.post('/assistant/documents/analyze', {
    documentIds,
    mode,
    prompt,
  }, { timeout: 45_000 }),
  removeDocument: (id) => apiClient.delete(`/assistant/documents/${encodeURIComponent(id)}`),
}
