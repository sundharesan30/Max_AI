import crypto from 'node:crypto'
import { getPrisma } from '../config/database.js'
import { getEnv } from '../config/env.js'
import { ApiError, notFound } from '../utils/apiError.js'

const SECRET_REDACTIONS = [
  /sk-[A-Za-z0-9_-]{16,}/g,
  /gsk_[A-Za-z0-9_-]{16,}/g,
  /AIza[0-9A-Za-z_-]{20,}/g,
  /Bearer\s+[A-Za-z0-9._-]{20,}/gi,
]

export function sanitizeSharedText(value, maxLen = 40_000) {
  let text = String(value ?? '').slice(0, maxLen)
  for (const pattern of SECRET_REDACTIONS) {
    text = text.replace(pattern, '[REDACTED]')
  }
  return text
}

export function generateShareToken() {
  return crypto.randomBytes(32).toString('base64url')
}

export function buildShareLinkInfo(token, requestOrigin = '') {
  const env = getEnv()
  const baseUrl = env.PUBLIC_SHARE_BASE_URL
    ? env.PUBLIC_SHARE_BASE_URL.replace(/\/+$/, '')
    : String(requestOrigin || `http://127.0.0.1:${env.PORT}`).replace(/\/+$/, '')
  const isLocalOnly = /^https?:\/\/(?:127\.0\.0\.1|localhost)(?::\d+)?$/i.test(baseUrl)
  const sharePath = `/api/shares/public/${token}/view`
  return {
    shareUrl: `${baseUrl}${sharePath}`,
    apiPath: `/api/shares/public/${token}`,
    isLocalOnly,
    deploymentNotice: isLocalOnly
      ? 'This link is served from your local MAX backend (localhost) and works only on this device/network until deployed with PUBLIC_SHARE_BASE_URL.'
      : 'Public read-only snapshot hosted at your configured MAX Share URL.',
  }
}

export function shareStatus(record, now = new Date()) {
  if (record.revokedAt) return 'REVOKED'
  if (record.expiresAt && new Date(record.expiresAt) <= now) return 'EXPIRED'
  return 'ACTIVE'
}

export async function createShareSnapshot(userId, input, requestOrigin = '') {
  const prisma = getPrisma()
  const resourceType = input.resourceType
  let title = sanitizeSharedText(input.title || 'MAX Shared Output', 180)
  let snapshot

  if (resourceType === 'CONVERSATION') {
    if (!input.resourceId) throw new ApiError(400, 'Conversation ID is required to share a conversation.')
    const conversation = await prisma.assistantConversation.findFirst({
      where: { id: input.resourceId, userId },
      include: { messages: { orderBy: { createdAt: 'asc' }, take: 200 } },
    })
    if (!conversation) throw notFound('Conversation')
    title = sanitizeSharedText(input.title || conversation.title || 'Shared Conversation', 180)
    snapshot = {
      kind: 'conversation',
      title,
      messages: (conversation.messages || [])
        .filter((m) => m.role === 'USER' || m.role === 'ASSISTANT')
        .map((m) => ({
          role: m.role.toLowerCase(),
          content: sanitizeSharedText(m.content),
          createdAt: m.createdAt,
        })),
    }
  } else if (resourceType === 'MESSAGE') {
    const body = sanitizeSharedText(input.content || '')
    if (!body.trim()) throw new ApiError(400, 'Message content cannot be empty when sharing.')
    snapshot = {
      kind: 'message',
      title,
      messages: [{ role: 'assistant', content: body }],
    }
  } else if (resourceType === 'DOCUMENT') {
    if (input.resourceId) {
      const doc = await prisma.assistantDocument.findFirst({
        where: { id: input.resourceId, userId },
        include: { chunks: { orderBy: { chunkIndex: 'asc' }, take: 20 } },
      })
      if (!doc) throw notFound('Document')
      title = sanitizeSharedText(input.title || doc.name, 180)
      const docContent = (doc.chunks || []).map((c) => c.content).join('\n\n')
      snapshot = {
        kind: 'document',
        title,
        mimeType: doc.mimeType,
        content: sanitizeSharedText(docContent || input.content || ''),
      }
    } else {
      const content = sanitizeSharedText(input.content || '')
      if (!content.trim()) throw new ApiError(400, 'Document content is required to share.')
      snapshot = {
        kind: 'document',
        title,
        metadata: input.metadata || {},
        content,
      }
    }
  } else if (resourceType === 'PROJECT_OUTPUT') {
    if (!input.resourceId) throw new ApiError(400, 'Project ID is required to share project output.')
    const project = await prisma.project.findFirst({
      where: { id: input.resourceId, userId },
    })
    if (!project) throw notFound('Project')
    title = sanitizeSharedText(input.title || `${project.name} — Summary`, 180)
    snapshot = {
      kind: 'project_output',
      title,
      projectName: project.name,
      description: sanitizeSharedText(project.description || ''),
      content: sanitizeSharedText(input.content || project.context || project.description || ''),
    }
  } else {
    throw new ApiError(400, 'Unsupported share resource type.')
  }

  const expiresAt = input.expiresInHours
    ? new Date(Date.now() + Number(input.expiresInHours) * 3_600_000)
    : null
  const token = generateShareToken()

  const created = await prisma.sharedArtifact.create({
    data: {
      userId,
      token,
      resourceType,
      resourceId: input.resourceId || null,
      title,
      accessMode: input.accessMode || 'READ_ONLY_LINK',
      snapshot,
      expiresAt,
    },
  })

  return {
    id: created.id,
    token: created.token,
    title: created.title,
    resourceType: created.resourceType,
    accessMode: created.accessMode,
    status: shareStatus(created),
    expiresAt: created.expiresAt,
    revokedAt: created.revokedAt,
    createdAt: created.createdAt,
    snapshot: created.snapshot,
    ...buildShareLinkInfo(created.token, requestOrigin),
  }
}

export async function listUserShares(userId, requestOrigin = '') {
  const items = await getPrisma().sharedArtifact.findMany({
    where: { userId },
    orderBy: { createdAt: 'desc' },
    take: 100,
  })
  return items.map((item) => ({
    id: item.id,
    token: item.token,
    title: item.title,
    resourceType: item.resourceType,
    accessMode: item.accessMode,
    status: shareStatus(item),
    expiresAt: item.expiresAt,
    revokedAt: item.revokedAt,
    createdAt: item.createdAt,
    ...buildShareLinkInfo(item.token, requestOrigin),
  }))
}

export async function revokeUserShare(userId, shareId) {
  const existing = await getPrisma().sharedArtifact.findFirst({ where: { id: shareId, userId } })
  if (!existing) throw notFound('Shared link')
  if (existing.revokedAt) return { id: existing.id, status: 'REVOKED', revokedAt: existing.revokedAt }
  const updated = await getPrisma().sharedArtifact.update({
    where: { id: existing.id },
    data: { revokedAt: new Date() },
  })
  return { id: updated.id, status: 'REVOKED', revokedAt: updated.revokedAt }
}

export async function deleteUserShare(userId, shareId) {
  const deleted = await getPrisma().sharedArtifact.deleteMany({ where: { id: shareId, userId } })
  if (!deleted.count) throw notFound('Shared link')
  return { deleted: true }
}

export async function resolvePublicShare(token, { viewerUserId = null } = {}) {
  const cleanToken = String(token || '').trim()
  if (!cleanToken) throw notFound('Shared link')
  const record = await getPrisma().sharedArtifact.findUnique({ where: { token: cleanToken } })
  if (!record) throw notFound('Shared link')
  if (record.revokedAt) {
    throw new ApiError(410, 'This shared link has been revoked by its owner.')
  }
  if (record.expiresAt && new Date(record.expiresAt) <= new Date()) {
    throw new ApiError(410, 'This shared link has expired.')
  }
  if (record.accessMode === 'AUTHENTICATED_READ_ONLY' && !viewerUserId) {
    throw new ApiError(401, 'Sign in to MAX to view this shared item.')
  }
  return {
    title: record.title,
    resourceType: record.resourceType,
    accessMode: record.accessMode,
    readOnly: true,
    createdAt: record.createdAt,
    expiresAt: record.expiresAt,
    snapshot: record.snapshot,
  }
}

export function renderPublicShareHtml(share) {
  const esc = (s) => String(s ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
  const snap = share.snapshot || {}
  const bodyHtml = Array.isArray(snap.messages)
    ? snap.messages.map((m) => `<article class="turn ${m.role === 'user' ? 'user' : 'assistant'}"><div class="role">${m.role === 'user' ? 'User' : 'MAX'}</div><pre>${esc(m.content)}</pre></article>`).join('\n')
    : `<article class="turn assistant"><pre>${esc(snap.content || '')}</pre></article>`

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${esc(share.title)} — MAX Share</title>
  <style>
    body { margin: 0; font-family: system-ui, -apple-system, sans-serif; background: #000000; color: #f5f5f7; line-height: 1.6; }
    main { max-width: 820px; margin: 0 auto; padding: 32px 20px; }
    header { border-top: 3px solid #e50914; border-bottom: 1px solid #222228; padding: 16px 0; margin-bottom: 24px; }
    .brand-badge { display: inline-flex; align-items: center; gap: 6px; font-weight: 800; letter-spacing: 0.08em; font-size: 0.78rem; color: #e50914; margin-bottom: 8px; }
    h1 { margin: 0 0 6px; font-size: 1.6rem; color: #ffffff; }
    .meta { color: #a1a1aa; font-size: 0.85rem; }
    .turn { background: #111114; border: 1px solid #222228; border-radius: 12px; padding: 16px 18px; margin-bottom: 14px; }
    .turn.user { background: #16161a; border-color: rgba(229, 9, 20, 0.25); }
    .role { font-size: 0.74rem; font-weight: 600; text-transform: uppercase; letter-spacing: 0.06em; color: #e50914; margin-bottom: 6px; }
    .turn.user .role { color: #a1a1aa; }
    pre { margin: 0; white-space: pre-wrap; font-family: inherit; }
  </style>
</head>
<body>
  <main>
    <header>
      <div class="brand-badge">MAX</div>
      <h1>${esc(share.title)}</h1>
      <div class="meta">MAX Share · Read-only snapshot · Shared ${esc(new Date(share.createdAt).toUTCString())}</div>
    </header>
    ${bodyHtml}
  </main>
</body>
</html>`
}
