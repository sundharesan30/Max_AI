import {
  bulkDeleteConversations,
  cancelAssistantAction,
  clearAllConversations,
  confirmAssistantAction,
  deleteConversation,
  exportAllConversations,
  exportConversation,
  getAssistantStatusWithDiscovery,
  getConversation,
  getProviderDiagnosticsReport,
  listConversations,
  refreshAssistantModels,
  sendAssistantMessage,
  streamAssistantMessage,
} from '../services/assistantService.js'
import { synthesizeVoice, transcribeVoice } from '../services/voiceService.js'
import { createStudioImage } from '../services/imageStudioService.js'
import {
  fetchVerifiedRemoteImage,
  loadOwnedAssistantMedia,
  verifyMediaToken,
} from '../services/attachmentStorageService.js'
import { verifyAccessToken } from '../utils/authTokens.js'
import { getUserProfile } from '../services/userService.js'
import { deleteAssistantDocument, ingestAssistantDocument, listAssistantDocuments } from '../services/documentRagService.js'
import { analyzeUserDocuments, assignDocumentToProject } from '../services/documentIntelligenceService.js'
import { ok } from '../utils/responses.js'

export async function message(req, res) {
  const ac = new AbortController()
  const onClose = () => {
    if (!res.writableFinished) ac.abort()
  }
  res.on('close', onClose)
  try {
    const user = await getUserProfile(req.user.id)
    const result = await sendAssistantMessage(req.user.id, user.timeZone, req.validated.body, { signal: ac.signal })
    if (ac.signal.aborted || res.writableEnded) return res
    return ok(res, result, 201)
  } catch (error) {
    if (ac.signal.aborted || error?.name === 'AbortError' || res.writableEnded) return res
    throw error
  } finally {
    res.off('close', onClose)
  }
}

export async function messageStream(req, res) {
  const ac = new AbortController()
  const onClose = () => {
    if (!res.writableFinished) ac.abort()
  }
  res.on('close', onClose)

  res.status(200)
  res.setHeader('Content-Type', 'text/event-stream; charset=utf-8')
  res.setHeader('Cache-Control', 'no-cache, no-transform')
  res.setHeader('Connection', 'keep-alive')
  res.setHeader('X-Accel-Buffering', 'no')
  res.flushHeaders?.()

  const writeEvent = (event, payload) => {
    if (ac.signal.aborted || res.writableEnded) return
    res.write(`event: ${event}\ndata: ${JSON.stringify(payload)}\n\n`)
  }

  try {
    const user = await getUserProfile(req.user.id)
    const result = await streamAssistantMessage(req.user.id, user.timeZone, req.validated.body, {
      signal: ac.signal,
      onDelta: (text) => writeEvent('delta', { text }),
    })
    if (ac.signal.aborted || res.writableEnded) return res
    writeEvent('done', result)
    return res.end()
  } catch (error) {
    if (ac.signal.aborted || error?.name === 'AbortError' || res.writableEnded) {
      return res.end()
    }
    writeEvent('error', {
      message: error?.message || 'Streaming request failed',
      status: error?.status || 500,
    })
    return res.end()
  } finally {
    res.off('close', onClose)
  }
}
export async function confirm(req, res) {
  const silentMessage = Boolean(req.body?.silent) || req.query?.silent === 'true'
  return ok(res, await confirmAssistantAction(req.user.id, req.validated.params.actionId, { silentMessage }))
}
export async function cancel(req, res) { return ok(res, await cancelAssistantAction(req.user.id, req.validated.params.actionId)) }
export async function conversations(req, res) { return ok(res, await listConversations(req.user.id, typeof req.query.projectId === 'string' ? req.query.projectId : null)) }
export async function conversation(req, res) { return ok(res, await getConversation(req.user.id, req.validated.params.id)) }
export async function removeConversation(req, res) { return ok(res, await deleteConversation(req.user.id, req.validated.params.id)) }
export async function bulkRemoveConversations(req, res) {
  return ok(res, await bulkDeleteConversations(req.user.id, req.validated.body.ids))
}
export async function clearConversations(req, res) {
  return ok(res, await clearAllConversations(req.user.id))
}
export async function exportOneConversation(req, res) {
  return ok(res, await exportConversation(req.user.id, req.validated.params.id, req.validated.query.format))
}
export async function exportConversations(req, res) {
  return ok(res, await exportAllConversations(req.user.id, req.validated.query.format))
}
export async function status(req, res) {
  const refresh = req.query.refresh === '1' || req.query.refresh === 'true'
  return ok(res, await getAssistantStatusWithDiscovery({ refresh }))
}
export async function refreshModels(req, res) {
  return ok(res, await refreshAssistantModels())
}
export async function diagnostics(req, res) {
  return ok(res, await getProviderDiagnosticsReport())
}
export async function transcribe(req, res) {
  const ac = new AbortController()
  const onClose = () => {
    if (!res.writableFinished) ac.abort()
  }
  res.on('close', onClose)
  try {
    const result = await transcribeVoice(req.validated.body.audio, { signal: ac.signal })
    if (ac.signal.aborted || res.writableEnded) return res
    return ok(res, result)
  } catch (error) {
    if (ac.signal.aborted || error?.name === 'AbortError' || res.writableEnded) return res
    throw error
  } finally {
    res.off('close', onClose)
  }
}
export async function speech(req, res) { return ok(res, await synthesizeVoice(req.validated.body)) }
export async function image(req, res) {
  const result = await createStudioImage(req.validated.body)
  const { buffer: _omitBuffer, ...serializable } = result || {}
  return ok(res, serializable, 201)
}

export async function mediaProxy(req, res) {
  const url = String(req.query.u || '')
  const exp = String(req.query.exp || '')
  const sig = String(req.query.sig || '')
  if (!url || !verifyMediaToken('proxy', url, exp, sig)) {
    return res.status(403).json({ success: false, message: 'Invalid or expired media token', errors: [] })
  }
  const ac = new AbortController()
  const onClose = () => {
    if (!res.writableFinished) ac.abort()
  }
  res.on('close', onClose)
  try {
    const result = await fetchVerifiedRemoteImage(url, { signal: ac.signal })
    if (ac.signal.aborted || res.writableEnded) return res
    res.setHeader('Content-Type', result.mimeType)
    res.setHeader('Cache-Control', 'private, max-age=900')
    res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin')
    res.setHeader('X-Content-Type-Options', 'nosniff')
    return res.status(200).send(result.buffer)
  } catch (error) {
    if (ac.signal.aborted || res.writableEnded) return res
    return res.status(error?.status || 502).json({ success: false, message: error?.message || 'Image unavailable', errors: [] })
  } finally {
    res.off('close', onClose)
  }
}

export async function mediaFile(req, res) {
  const mediaId = String(req.params.mediaId || '').trim()
  if (!mediaId || mediaId.length > 100) {
    return res.status(400).json({ success: false, message: 'Invalid media ID', errors: [] })
  }
  let ownerUserId = null
  const auth = req.headers.authorization
  if (auth?.startsWith('Bearer ')) {
    try {
      const payload = verifyAccessToken(auth.slice(7))
      if (payload?.userId) ownerUserId = String(payload.userId)
    } catch {
      ownerUserId = null
    }
  }
  if (!ownerUserId) {
    const uid = String(req.query.uid || '')
    const exp = String(req.query.exp || '')
    const sig = String(req.query.sig || '')
    if (uid && verifyMediaToken('media', `${mediaId}:${uid}`, exp, sig)) {
      ownerUserId = uid
    }
  }
  if (!ownerUserId) {
    return res.status(401).json({ success: false, message: 'Authentication required', errors: [] })
  }
  const found = await loadOwnedAssistantMedia(mediaId, ownerUserId)
  if (!found) {
    return res.status(404).json({ success: false, message: 'Media not found', errors: [] })
  }
  res.setHeader('Content-Type', found.record.mimeType)
  res.setHeader('Cache-Control', 'private, max-age=3600')
  res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin')
  res.setHeader('X-Content-Type-Options', 'nosniff')
  if (req.query.download === '1' || req.query.download === 'true') {
    const safeName = String(found.record.filename || 'image.png').replace(/["\r\n]/g, '_')
    res.setHeader('Content-Disposition', `attachment; filename="${safeName}"`)
  }
  return res.status(200).send(found.buffer)
}
export async function createDocument(req, res) {
  const { document, projectId, provider, model } = req.validated.body
  return ok(res, await ingestAssistantDocument(req.user.id, {
    ...document,
    projectId: projectId || null,
    ocrProvider: provider,
    ocrModel: model,
  }), 201)
}
export async function documents(req, res) {
  const projectId = typeof req.query.projectId === 'string' && req.query.projectId ? req.query.projectId : null
  return ok(res, await listAssistantDocuments(req.user.id, undefined, projectId))
}
export async function removeDocument(req, res) { return ok(res, await deleteAssistantDocument(req.user.id, req.validated.params.id)) }
export async function assignDocumentProject(req, res) {
  return ok(res, await assignDocumentToProject(req.user.id, req.validated.params.id, req.validated.body.projectId))
}
export async function analyzeDocuments(req, res) {
  return ok(res, await analyzeUserDocuments(req.user.id, req.validated.body))
}
