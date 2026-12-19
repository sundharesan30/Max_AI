import { createHash, createHmac, randomUUID, timingSafeEqual } from 'node:crypto'
import dns from 'node:dns/promises'
import fs from 'node:fs/promises'
import net from 'node:net'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { getPrisma } from '../config/database.js'
import { getEnv } from '../config/env.js'
import { ApiError } from '../utils/apiError.js'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const MEDIA_STORAGE_ROOT = path.resolve(__dirname, '..', '..', 'storage', 'assistant-media')
const MAX_MEDIA_BYTES = 8 * 1024 * 1024
const PROXY_CACHE_MAX = 80
const PROXY_CACHE_TTL_MS = 15 * 60_000
const MEDIA_SIG_TTL_MS = 7 * 24 * 60 * 60 * 1000
const proxyImageCache = new Map()

const MIME_TO_EXT = {
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/jpg': 'jpg',
  'image/webp': 'webp',
  'image/gif': 'gif',
}

export function detectImageFormat(buffer) {
  if (!Buffer.isBuffer(buffer) || buffer.length < 12) return null
  if (buffer[0] === 0x89 && buffer[1] === 0x50 && buffer[2] === 0x4e && buffer[3] === 0x47
    && buffer[4] === 0x0d && buffer[5] === 0x0a && buffer[6] === 0x1a && buffer[7] === 0x0a) {
    return { mimeType: 'image/png', ext: 'png' }
  }
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return { mimeType: 'image/jpeg', ext: 'jpg' }
  }
  if (buffer.subarray(0, 4).toString('ascii') === 'RIFF' && buffer.subarray(8, 12).toString('ascii') === 'WEBP') {
    return { mimeType: 'image/webp', ext: 'webp' }
  }
  if (buffer.subarray(0, 6).toString('ascii') === 'GIF87a' || buffer.subarray(0, 6).toString('ascii') === 'GIF89a') {
    return { mimeType: 'image/gif', ext: 'gif' }
  }
  return null
}

export function decodeValidatedImageDataUrl(dataUrl) {
  const match = /^data:(image\/(?:png|jpeg|jpg|webp|gif));base64,([a-z0-9+/=\r\n]+)$/i.exec(String(dataUrl || '').trim())
  if (!match) {
    throw new ApiError(400, 'Invalid image attachment encoding. Use PNG, JPEG, WEBP, or GIF.')
  }
  const buffer = Buffer.from(match[2].replace(/\s+/g, ''), 'base64')
  if (!buffer.length) {
    throw new ApiError(400, 'Image attachment is empty.')
  }
  if (buffer.length > MAX_MEDIA_BYTES) {
    throw new ApiError(413, 'Image attachment exceeds the 8 MB limit.')
  }
  const detected = detectImageFormat(buffer)
  if (!detected) {
    throw new ApiError(400, 'The uploaded file is not a valid PNG, JPEG, WEBP, or GIF image.')
  }
  return {
    buffer,
    mimeType: detected.mimeType,
    ext: detected.ext,
  }
}

function hmacSign(purpose, payload, expMs) {
  const secret = getEnv().JWT_SECRET
  return createHmac('sha256', secret)
    .update(`${purpose}:${payload}:${expMs}`)
    .digest('base64url')
}

export function verifyMediaToken(purpose, payload, expRaw, sig) {
  const exp = Number(expRaw)
  if (!Number.isFinite(exp) || exp < Date.now() || !sig) return false
  const expected = hmacSign(purpose, payload, exp)
  const a = Buffer.from(String(sig), 'utf8')
  const b = Buffer.from(expected, 'utf8')
  if (a.length !== b.length) return false
  return timingSafeEqual(a, b)
}

export function buildSignedMediaUrl(mediaId, userId) {
  const exp = Date.now() + MEDIA_SIG_TTL_MS
  const sig = hmacSign('media', `${mediaId}:${userId}`, exp)
  return `/api/assistant/media/${encodeURIComponent(mediaId)}?uid=${encodeURIComponent(userId)}&exp=${exp}&sig=${encodeURIComponent(sig)}`
}

export function buildSignedImageProxyUrl(httpsUrl) {
  const exp = Date.now() + MEDIA_SIG_TTL_MS
  const sig = hmacSign('proxy', String(httpsUrl || ''), exp)
  return `/api/assistant/media/proxy?u=${encodeURIComponent(httpsUrl)}&exp=${exp}&sig=${encodeURIComponent(sig)}`
}

function safeUserFolder(userId) {
  return String(userId || 'unknown').replace(/[^a-z0-9_-]/gi, '_')
}

function safeExt(mimeType) {
  return MIME_TO_EXT[String(mimeType || '').toLowerCase()] || 'png'
}

export async function saveAssistantMedia({
  userId,
  conversationId = null,
  kind = 'upload_image',
  filename = 'image.png',
  buffer,
  mimeType = null,
  prompt = null,
  provider = null,
  model = null,
}) {
  if (!Buffer.isBuffer(buffer) || !buffer.length) {
    throw new ApiError(400, 'Cannot save empty image buffer.')
  }
  const detected = detectImageFormat(buffer)
  if (!detected) {
    throw new ApiError(400, 'Image payload did not match a supported raster format (PNG, JPEG, WEBP, GIF).')
  }
  const finalMime = detected.mimeType || mimeType || 'image/png'
  const ext = detected.ext || safeExt(finalMime)
  const mediaId = randomUUID().replace(/-/g, '')
  const userDir = path.join(MEDIA_STORAGE_ROOT, safeUserFolder(userId))
  await fs.mkdir(userDir, { recursive: true })
  const safeBaseName = String(filename || `image.${ext}`)
    .replace(/[^\w.\- ]+/g, '_')
    .slice(0, 140) || `image.${ext}`
  const relativePath = path.join(safeUserFolder(userId), `${mediaId}.${ext}`)
  const absolutePath = path.join(MEDIA_STORAGE_ROOT, relativePath)
  await fs.writeFile(absolutePath, buffer)

  const checksum = createHash('sha256').update(buffer).digest('hex')
  const prisma = getPrisma()
  if (prisma.assistantMedia?.create) {
    await prisma.assistantMedia.create({
      data: {
        id: mediaId,
        userId,
        conversationId: conversationId || null,
        kind,
        filename: safeBaseName,
        mimeType: finalMime,
        byteSize: buffer.byteLength,
        storagePath: relativePath,
        checksum,
        prompt: prompt ? String(prompt).slice(0, 1000) : null,
        provider: provider ? String(provider).slice(0, 40) : null,
        model: model ? String(model).slice(0, 120) : null,
      },
    })
  }

  return {
    id: mediaId,
    kind,
    filename: safeBaseName,
    mimeType: finalMime,
    size: buffer.byteLength,
    url: buildSignedMediaUrl(mediaId, userId),
  }
}

export async function loadOwnedAssistantMedia(mediaId, userId) {
  const prisma = getPrisma()
  const record = await prisma.assistantMedia?.findFirst?.({
    where: { id: mediaId, userId },
  })
  if (!record) return null
  const absolutePath = path.resolve(MEDIA_STORAGE_ROOT, record.storagePath)
  if (!absolutePath.startsWith(MEDIA_STORAGE_ROOT + path.sep)) {
    return null
  }
  const buffer = await fs.readFile(absolutePath).catch(() => null)
  if (!buffer) return null
  return { record, buffer }
}

function isDisallowedIpAddress(ip) {
  const kind = net.isIP(ip)
  if (!kind) return true
  if (kind === 4) {
    const [a, b] = ip.split('.').map(Number)
    if (a === 10 || a === 127 || a === 0) return true
    if (a === 169 && b === 254) return true
    if (a === 172 && b >= 16 && b <= 31) return true
    if (a === 192 && b === 168) return true
    if (a === 100 && b >= 64 && b <= 127) return true
    if (a >= 224) return true
    return false
  }
  const lower = ip.toLowerCase()
  return lower === '::1'
    || lower === '::'
    || lower.startsWith('fe80:')
    || lower.startsWith('fc')
    || lower.startsWith('fd')
    || lower.startsWith('::ffff:127.')
    || lower.startsWith('::ffff:10.')
    || lower.startsWith('::ffff:192.168.')
    || lower.startsWith('::ffff:169.254.')
}

async function assertSafePublicHttpsUrl(rawUrl) {
  let parsed
  try {
    parsed = new URL(String(rawUrl || ''))
  } catch {
    throw new ApiError(400, 'Invalid image URL')
  }
  if (parsed.protocol !== 'https:') {
    throw new ApiError(400, 'Only HTTPS image URLs are allowed')
  }
  const host = parsed.hostname.toLowerCase()
  if (!host || host === 'localhost' || host.endsWith('.local') || host.endsWith('.internal')) {
    throw new ApiError(403, 'Disallowed image host')
  }
  if (net.isIP(host)) {
    if (isDisallowedIpAddress(host)) throw new ApiError(403, 'Disallowed image IP address')
    return parsed
  }
  const resolved = await dns.lookup(host, { all: true }).catch(() => [])
  if (!resolved.length || resolved.some((entry) => isDisallowedIpAddress(entry.address))) {
    throw new ApiError(403, 'Blocked non-public image host')
  }
  return parsed
}

export async function fetchVerifiedRemoteImage(rawUrl, { signal, timeoutMs = 7000, fetchImpl = fetch } = {}) {
  const cached = proxyImageCache.get(rawUrl)
  if (cached && cached.expiresAt > Date.now()) {
    return cached.value
  }

  let currentUrl = (await assertSafePublicHttpsUrl(rawUrl)).toString()
  let response = null
  for (let hop = 0; hop < 4; hop += 1) {
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), timeoutMs)
    const compositeSignal = signal && typeof AbortSignal.any === 'function'
      ? AbortSignal.any([signal, controller.signal])
      : controller.signal
    try {
      response = await fetchImpl(currentUrl, {
        redirect: 'manual',
        headers: {
          'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
          Accept: 'image/avif,image/webp,image/png,image/jpeg,image/*,*/*;q=0.8',
          Referer: new URL(currentUrl).origin + '/',
        },
        signal: compositeSignal,
      })
    } finally {
      clearTimeout(timer)
    }

    if (response.status >= 300 && response.status < 400) {
      const location = response.headers.get('location')
      if (!location) throw new ApiError(502, 'Redirect without location')
      const nextParsed = new URL(location, currentUrl)
      currentUrl = (await assertSafePublicHttpsUrl(nextParsed.toString())).toString()
      continue
    }
    break
  }

  if (!response?.ok) {
    throw new ApiError(502, `Remote image unavailable (${response?.status || 'network'})`)
  }
  const contentType = String(response.headers.get('content-type') || '').toLowerCase()
  if (contentType.includes('svg') || (!contentType.startsWith('image/') && contentType !== 'application/octet-stream')) {
    throw new ApiError(415, `Remote resource is not a supported raster image (${contentType || 'unknown'})`)
  }
  const contentLength = Number(response.headers.get('content-length') || 0)
  if (contentLength > MAX_MEDIA_BYTES) {
    throw new ApiError(413, 'Remote image is too large')
  }
  const arrayBuf = await response.arrayBuffer()
  const buffer = Buffer.from(arrayBuf)
  if (buffer.byteLength < 512 || buffer.byteLength > MAX_MEDIA_BYTES) {
    throw new ApiError(422, 'Remote image payload invalid or too small')
  }
  const detected = detectImageFormat(buffer)
  if (!detected) {
    throw new ApiError(415, 'Remote payload is not a valid raster image')
  }

  const result = { buffer, mimeType: detected.mimeType }
  if (proxyImageCache.size >= PROXY_CACHE_MAX) {
    proxyImageCache.delete(proxyImageCache.keys().next().value)
  }
  proxyImageCache.set(rawUrl, { value: result, expiresAt: Date.now() + PROXY_CACHE_TTL_MS })
  return result
}

export function hydrateMessageAttachments(rawAttachments, userId) {
  if (!Array.isArray(rawAttachments) || !rawAttachments.length) return []
  return rawAttachments
    .filter((item) => item && typeof item === 'object')
    .map((item) => {
      if (item.mediaId && userId) {
        return {
          ...item,
          url: buildSignedMediaUrl(item.mediaId, userId),
        }
      }
      if (item.kind === 'web_image' && item.imageUrl) {
        return {
          ...item,
          proxyUrl: buildSignedImageProxyUrl(item.imageUrl),
        }
      }
      return item
    })
}
