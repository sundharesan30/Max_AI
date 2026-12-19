const trustedAssistantImageHosts = new Set(['upload.wikimedia.org', 'thumb.wikimedia.org'])
const dataImagePattern = /^data:image\/(?:png|jpeg|jpg|webp|gif);base64,[a-z0-9+/=\s]+$/i

export function assistantApiOrigin() {
  const configured = (typeof import.meta !== 'undefined' && import.meta?.env?.VITE_API_BASE_URL)
    || 'http://127.0.0.1:5000/api'
  try {
    return new URL(configured).origin
  } catch {
    return 'http://127.0.0.1:5000'
  }
}

export function resolveAssistantMediaUrl(value) {
  const raw = String(value || '').trim()
  if (!raw) return ''
  if (raw.startsWith('/api/assistant/media/')) {
    return `${assistantApiOrigin()}${raw}`
  }
  return raw
}

export function trustedAssistantImageUrl(value) {
  const raw = String(value || '').trim()
  if (!raw) return null
  if (dataImagePattern.test(raw)) return raw
  if (raw.startsWith('blob:')) return raw
  if (raw.startsWith('/api/assistant/media/')) {
    return `${assistantApiOrigin()}${raw}`
  }
  try {
    const parsed = new URL(raw)
    if (parsed.origin === assistantApiOrigin() && parsed.pathname.startsWith('/api/assistant/media/')) {
      return parsed.toString()
    }
    return parsed.protocol === 'https:' && trustedAssistantImageHosts.has(parsed.hostname)
      ? parsed.toString()
      : null
  } catch {
    return null
  }
}

export function attachmentImageSrc(attachment) {
  if (!attachment || typeof attachment !== 'object') return ''
  if (attachment.proxyUrl) return resolveAssistantMediaUrl(attachment.proxyUrl)
  if (attachment.url) return resolveAssistantMediaUrl(attachment.url)
  if (attachment.preview) return resolveAssistantMediaUrl(attachment.preview)
  if (attachment.dataUrl) return resolveAssistantMediaUrl(attachment.dataUrl)
  if (attachment.imageUrl) return trustedAssistantImageUrl(attachment.imageUrl) || ''
  return ''
}
