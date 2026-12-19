import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'node:crypto'
import { z } from 'zod'
import { getPrisma } from '../config/database.js'
import { getEnv } from '../config/env.js'
import { ApiError } from '../utils/apiError.js'

const OAUTH_STATE_TTL_MS = 10 * 60_000
const pendingOAuthStates = new Map()

const PROVIDER_METADATA = Object.freeze({
  GOOGLE: {
    id: 'GOOGLE',
    label: 'Google (Gmail & Calendar)',
    clientIdField: 'GOOGLE_OAUTH_CLIENT_ID',
    clientSecretField: 'GOOGLE_OAUTH_CLIENT_SECRET',
    authUrl: 'https://accounts.google.com/o/oauth2/v2/auth',
    tokenUrl: 'https://oauth2.googleapis.com/token',
    scopes: [
      'openid',
      'email',
      'profile',
      'https://www.googleapis.com/auth/gmail.readonly',
      'https://www.googleapis.com/auth/gmail.compose',
      'https://www.googleapis.com/auth/calendar.events',
    ],
  },
  MICROSOFT: {
    id: 'MICROSOFT',
    label: 'Microsoft 365 (Outlook Mail & Calendar)',
    clientIdField: 'MICROSOFT_OAUTH_CLIENT_ID',
    clientSecretField: 'MICROSOFT_OAUTH_CLIENT_SECRET',
    authUrl: 'https://login.microsoftonline.com/common/oauth2/v2.0/authorize',
    tokenUrl: 'https://login.microsoftonline.com/common/oauth2/v2.0/token',
    scopes: [
      'openid',
      'email',
      'profile',
      'offline_access',
      'https://graph.microsoft.com/Mail.ReadWrite',
      'https://graph.microsoft.com/Mail.Send',
      'https://graph.microsoft.com/Calendars.ReadWrite',
    ],
  },
})

function encryptionKey(env = getEnv()) {
  return createHash('sha256').update(`mymate-oauth:${env.JWT_SECRET}`).digest()
}

export function encryptTokens(tokenPayload, env = getEnv()) {
  const key = encryptionKey(env)
  const iv = randomBytes(12)
  const cipher = createCipheriv('aes-256-gcm', key, iv)
  const plaintext = Buffer.from(JSON.stringify(tokenPayload), 'utf8')
  const encrypted = Buffer.concat([cipher.update(plaintext), cipher.final()])
  const tag = cipher.getAuthTag()
  return `${iv.toString('base64url')}.${tag.toString('base64url')}.${encrypted.toString('base64url')}`
}

export function decryptTokens(encoded, env = getEnv()) {
  const parts = String(encoded || '').split('.')
  if (parts.length !== 3) throw new ApiError(500, 'Stored connector token payload is malformed')
  const [ivB64, tagB64, dataB64] = parts
  const decipher = createDecipheriv('aes-256-gcm', encryptionKey(env), Buffer.from(ivB64, 'base64url'))
  decipher.setAuthTag(Buffer.from(tagB64, 'base64url'))
  const decrypted = Buffer.concat([
    decipher.update(Buffer.from(dataB64, 'base64url')),
    decipher.final(),
  ])
  return JSON.parse(decrypted.toString('utf8'))
}

function base64UrlSha256(value) {
  return createHash('sha256').update(value).digest('base64url')
}

function pruneExpiredStates() {
  const now = Date.now()
  for (const [state, entry] of pendingOAuthStates.entries()) {
    if (entry.expiresAt <= now) pendingOAuthStates.delete(state)
  }
}

export function providerConfiguration(providerId, env = getEnv()) {
  const meta = PROVIDER_METADATA[String(providerId || '').toUpperCase()]
  if (!meta) throw new ApiError(400, `Unsupported connector provider: ${providerId}`)
  const clientId = String(env[meta.clientIdField] || '').trim()
  const clientSecret = String(env[meta.clientSecretField] || '').trim()
  const redirectUri = `${env.OAUTH_REDIRECT_BASE_URL.replace(/\/$/, '')}/${meta.id.toLowerCase()}/callback`
  return {
    ...meta,
    clientId,
    clientSecret,
    redirectUri,
    oauthConfigured: Boolean(clientId && clientSecret),
  }
}

export async function getConnectorStatus(userId) {
  const env = getEnv()
  const accounts = await getPrisma().connectedAccount.findMany({
    where: { userId },
    select: {
      id: true,
      provider: true,
      email: true,
      displayName: true,
      scopes: true,
      status: true,
      lastSyncedAt: true,
      updatedAt: true,
    },
  })
  const byProvider = new Map(accounts.map((acc) => [acc.provider, acc]))
  return Object.keys(PROVIDER_METADATA).map((providerId) => {
    const cfg = providerConfiguration(providerId, env)
    const connected = byProvider.get(providerId) || null
    return {
      provider: providerId,
      label: cfg.label,
      oauthConfigured: cfg.oauthConfigured,
      connected: Boolean(connected && connected.status === 'CONNECTED'),
      status: connected?.status || 'DISCONNECTED',
      email: connected?.email || null,
      displayName: connected?.displayName || null,
      scopes: connected?.scopes || [],
      lastSyncedAt: connected?.lastSyncedAt || null,
      redirectUri: cfg.redirectUri,
      requiredEnvVars: [cfg.clientIdField, cfg.clientSecretField],
    }
  })
}

export function createAuthorizationUrl(userId, providerId) {
  pruneExpiredStates()
  const cfg = providerConfiguration(providerId)
  if (!cfg.oauthConfigured) {
    throw new ApiError(
      412,
      `${cfg.label} OAuth is not configured on the server. Set ${cfg.clientIdField} and ${cfg.clientSecretField} in server/.env to enable real OAuth connection.`,
    )
  }
  const state = randomBytes(24).toString('base64url')
  const codeVerifier = randomBytes(32).toString('base64url')
  pendingOAuthStates.set(state, {
    userId,
    provider: cfg.id,
    codeVerifier,
    expiresAt: Date.now() + OAUTH_STATE_TTL_MS,
  })
  const url = new URL(cfg.authUrl)
  url.searchParams.set('client_id', cfg.clientId)
  url.searchParams.set('redirect_uri', cfg.redirectUri)
  url.searchParams.set('response_type', 'code')
  url.searchParams.set('scope', cfg.scopes.join(' '))
  url.searchParams.set('state', state)
  url.searchParams.set('code_challenge', base64UrlSha256(codeVerifier))
  url.searchParams.set('code_challenge_method', 'S256')
  if (cfg.id === 'GOOGLE') {
    url.searchParams.set('access_type', 'offline')
    url.searchParams.set('prompt', 'consent')
  }
  return { authorizationUrl: url.toString(), provider: cfg.id }
}

export async function completeOAuthCallback(providerId, { code, state }, fetchImpl = globalThis.fetch) {
  pruneExpiredStates()
  const pending = pendingOAuthStates.get(state)
  const normalizedProvider = String(providerId || '').toUpperCase()
  if (!pending || pending.provider !== normalizedProvider || pending.expiresAt <= Date.now()) {
    throw new ApiError(400, 'OAuth session state is invalid or expired. Start the connection flow again.')
  }
  pendingOAuthStates.delete(state)

  const cfg = providerConfiguration(normalizedProvider)
  if (!cfg.oauthConfigured) {
    throw new ApiError(412, `${cfg.label} OAuth credentials are not configured on the server.`)
  }

  const body = new URLSearchParams({
    client_id: cfg.clientId,
    client_secret: cfg.clientSecret,
    code: String(code || ''),
    code_verifier: pending.codeVerifier,
    redirect_uri: cfg.redirectUri,
    grant_type: 'authorization_code',
  })

  const tokenRes = await fetchImpl(cfg.tokenUrl, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: body.toString(),
  })
  const tokenJson = await tokenRes.json().catch(() => ({}))
  if (!tokenRes.ok || !tokenJson.access_token) {
    throw new ApiError(502, `OAuth token exchange failed for ${cfg.label}`)
  }

  let email = null
  let displayName = null
  try {
    if (normalizedProvider === 'GOOGLE') {
      const profileRes = await fetchImpl('https://www.googleapis.com/oauth2/v2/userinfo', {
        headers: { Authorization: `Bearer ${tokenJson.access_token}` },
      })
      const profile = await profileRes.json().catch(() => ({}))
      email = profile.email || null
      displayName = profile.name || null
    } else {
      const profileRes = await fetchImpl('https://graph.microsoft.com/v1.0/me', {
        headers: { Authorization: `Bearer ${tokenJson.access_token}` },
      })
      const profile = await profileRes.json().catch(() => ({}))
      email = profile.mail || profile.userPrincipalName || null
      displayName = profile.displayName || null
    }
  } catch {
    // Non-fatal profile lookup failure
  }

  const expiresAt = Date.now() + ((Number(tokenJson.expires_in) || 3600) * 1000)
  const encryptedTokens = encryptTokens({
    accessToken: tokenJson.access_token,
    refreshToken: tokenJson.refresh_token || null,
    expiresAt,
  })

  return getPrisma().connectedAccount.upsert({
    where: { userId_provider: { userId: pending.userId, provider: normalizedProvider } },
    create: {
      userId: pending.userId,
      provider: normalizedProvider,
      email,
      displayName,
      scopes: String(tokenJson.scope || cfg.scopes.join(' ')).split(/\s+/).filter(Boolean),
      encryptedTokens,
      status: 'CONNECTED',
      lastSyncedAt: new Date(),
    },
    update: {
      email,
      displayName,
      scopes: String(tokenJson.scope || cfg.scopes.join(' ')).split(/\s+/).filter(Boolean),
      encryptedTokens,
      status: 'CONNECTED',
      lastSyncedAt: new Date(),
    },
  })
}

export async function disconnectAccount(userId, providerId) {
  const normalizedProvider = String(providerId || '').toUpperCase()
  if (!PROVIDER_METADATA[normalizedProvider]) {
    throw new ApiError(400, 'Unsupported connector provider')
  }
  await getPrisma().connectedAccount.deleteMany({
    where: { userId, provider: normalizedProvider },
  })
  return { disconnected: true, provider: normalizedProvider }
}

async function resolveUsableAccessToken(userId, providerId = null, fetchImpl = globalThis.fetch) {
  const prisma = getPrisma()
  const where = providerId
    ? { userId, provider: String(providerId).toUpperCase(), status: 'CONNECTED' }
    : { userId, status: 'CONNECTED' }
  const account = await prisma.connectedAccount.findFirst({ where, orderBy: { updatedAt: 'desc' } })
  if (!account) {
    throw new ApiError(
      412,
      'No email or calendar provider is connected yet. Connect Google or Microsoft in Settings -> Connected Accounts first.',
    )
  }

  const tokens = decryptTokens(account.encryptedTokens)
  if (tokens.expiresAt && tokens.expiresAt > Date.now() + 60_000) {
    return { account, accessToken: tokens.accessToken }
  }
  if (!tokens.refreshToken) {
    return { account, accessToken: tokens.accessToken }
  }

  const cfg = providerConfiguration(account.provider)
  if (!cfg.oauthConfigured) return { account, accessToken: tokens.accessToken }

  const refreshBody = new URLSearchParams({
    client_id: cfg.clientId,
    client_secret: cfg.clientSecret,
    refresh_token: tokens.refreshToken,
    grant_type: 'refresh_token',
  })
  const res = await fetchImpl(cfg.tokenUrl, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: refreshBody.toString(),
  })
  const json = await res.json().catch(() => ({}))
  if (!res.ok || !json.access_token) {
    await prisma.connectedAccount.update({
      where: { id: account.id },
      data: { status: 'ERROR' },
    })
    throw new ApiError(401, `Your ${cfg.label} session expired. Please reconnect in Settings.`)
  }
  const updatedEncrypted = encryptTokens({
    accessToken: json.access_token,
    refreshToken: json.refresh_token || tokens.refreshToken,
    expiresAt: Date.now() + ((Number(json.expires_in) || 3600) * 1000),
  })
  await prisma.connectedAccount.update({
    where: { id: account.id },
    data: { encryptedTokens: updatedEncrypted, lastSyncedAt: new Date() },
  })
  return { account, accessToken: json.access_token }
}

export async function listConnectedEmails(userId, { query = '', maxResults = 15, provider = null } = {}, fetchImpl = globalThis.fetch) {
  const { account, accessToken } = await resolveUsableAccessToken(userId, provider, fetchImpl)
  const limit = Math.min(30, Math.max(1, Number(maxResults) || 15))
  if (account.provider === 'GOOGLE') {
    const listUrl = new URL('https://gmail.googleapis.com/gmail/v1/users/me/messages')
    listUrl.searchParams.set('maxResults', String(limit))
    if (query) listUrl.searchParams.set('q', query)
    const listRes = await fetchImpl(listUrl.toString(), { headers: { Authorization: `Bearer ${accessToken}` } })
    const listJson = await listRes.json().catch(() => ({}))
    if (!listRes.ok) throw new ApiError(502, 'Could not fetch Gmail messages')
    const ids = (listJson.messages || []).slice(0, limit).map((m) => m.id)
    const messages = await Promise.all(ids.map(async (id) => {
      const r = await fetchImpl(`https://gmail.googleapis.com/gmail/v1/users/me/messages/${encodeURIComponent(id)}?format=metadata&metadataHeaders=Subject&metadataHeaders=From&metadataHeaders=Date`, {
        headers: { Authorization: `Bearer ${accessToken}` },
      })
      const item = await r.json().catch(() => ({}))
      const headers = new Map((item.payload?.headers || []).map((h) => [h.name, h.value]))
      return {
        id: item.id,
        provider: 'GOOGLE',
        subject: headers.get('Subject') || '(No subject)',
        from: headers.get('From') || '',
        date: headers.get('Date') || '',
        snippet: item.snippet || '',
      }
    }))
    return { provider: 'GOOGLE', accountEmail: account.email, messages }
  }

  const graphUrl = new URL('https://graph.microsoft.com/v1.0/me/messages')
  graphUrl.searchParams.set('$top', String(limit))
  graphUrl.searchParams.set('$select', 'id,subject,from,receivedDateTime,bodyPreview')
  if (query) graphUrl.searchParams.set('$search', `"${query.replace(/"/g, '')}"`)
  const res = await fetchImpl(graphUrl.toString(), { headers: { Authorization: `Bearer ${accessToken}` } })
  const json = await res.json().catch(() => ({}))
  if (!res.ok) throw new ApiError(502, 'Could not fetch Outlook messages')
  return {
    provider: 'MICROSOFT',
    accountEmail: account.email,
    messages: (json.value || []).map((item) => ({
      id: item.id,
      provider: 'MICROSOFT',
      subject: item.subject || '(No subject)',
      from: item.from?.emailAddress?.address || '',
      date: item.receivedDateTime || '',
      snippet: item.bodyPreview || '',
    })),
  }
}

export const sendConnectedEmailSchema = z.object({
  provider: z.enum(['GOOGLE', 'MICROSOFT']).optional().nullable(),
  to: z.string().trim().email().max(254),
  subject: z.string().trim().min(1).max(200),
  body: z.string().trim().min(1).max(10_000),
}).strict()

export async function sendConnectedEmail(userId, input, fetchImpl = globalThis.fetch) {
  const payload = sendConnectedEmailSchema.parse(input)
  const { account, accessToken } = await resolveUsableAccessToken(userId, payload.provider, fetchImpl)
  if (account.provider === 'GOOGLE') {
    const rawMime = [
      `To: ${payload.to}`,
      `Subject: ${payload.subject}`,
      'Content-Type: text/plain; charset="UTF-8"',
      '',
      payload.body,
    ].join('\r\n')
    const raw = Buffer.from(rawMime, 'utf8').toString('base64url')
    const res = await fetchImpl('https://gmail.googleapis.com/gmail/v1/users/me/messages/send', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ raw }),
    })
    if (!res.ok) throw new ApiError(502, 'Failed to send email via Gmail')
    const data = await res.json().catch(() => ({}))
    return { sent: true, provider: 'GOOGLE', messageId: data.id || null }
  }

  const res = await fetchImpl('https://graph.microsoft.com/v1.0/me/sendMail', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      message: {
        subject: payload.subject,
        body: { contentType: 'Text', content: payload.body },
        toRecipients: [{ emailAddress: { address: payload.to } }],
      },
      saveToSentItems: true,
    }),
  })
  if (!res.ok) throw new ApiError(502, 'Failed to send email via Outlook')
  return { sent: true, provider: 'MICROSOFT', messageId: null }
}

export const createConnectedEventSchema = z.object({
  provider: z.enum(['GOOGLE', 'MICROSOFT']).optional().nullable(),
  title: z.string().trim().min(1).max(200),
  description: z.string().trim().max(2000).optional().default(''),
  startIso: z.iso.datetime({ offset: true }),
  endIso: z.iso.datetime({ offset: true }),
}).strict()

export async function listConnectedCalendarEvents(userId, { provider = null, maxResults = 20 } = {}, fetchImpl = globalThis.fetch) {
  const { account, accessToken } = await resolveUsableAccessToken(userId, provider, fetchImpl)
  const limit = Math.min(50, Math.max(1, Number(maxResults) || 20))
  const nowIso = new Date().toISOString()

  if (account.provider === 'GOOGLE') {
    const url = new URL('https://www.googleapis.com/calendar/v3/calendars/primary/events')
    url.searchParams.set('maxResults', String(limit))
    url.searchParams.set('singleEvents', 'true')
    url.searchParams.set('orderBy', 'startTime')
    url.searchParams.set('timeMin', nowIso)
    const res = await fetchImpl(url.toString(), { headers: { Authorization: `Bearer ${accessToken}` } })
    const json = await res.json().catch(() => ({}))
    if (!res.ok) throw new ApiError(502, 'Could not fetch Google Calendar events')
    return {
      provider: 'GOOGLE',
      events: (json.items || []).map((ev) => ({
        id: ev.id,
        title: ev.summary || '(Untitled event)',
        start: ev.start?.dateTime || ev.start?.date || '',
        end: ev.end?.dateTime || ev.end?.date || '',
        description: ev.description || '',
      })),
    }
  }

  const url = new URL('https://graph.microsoft.com/v1.0/me/events')
  url.searchParams.set('$top', String(limit))
  url.searchParams.set('$select', 'id,subject,start,end,bodyPreview')
  const res = await fetchImpl(url.toString(), { headers: { Authorization: `Bearer ${accessToken}` } })
  const json = await res.json().catch(() => ({}))
  if (!res.ok) throw new ApiError(502, 'Could not fetch Outlook Calendar events')
  return {
    provider: 'MICROSOFT',
    events: (json.value || []).map((ev) => ({
      id: ev.id,
      title: ev.subject || '(Untitled event)',
      start: ev.start?.dateTime || '',
      end: ev.end?.dateTime || '',
      description: ev.bodyPreview || '',
    })),
  }
}

export async function createConnectedCalendarEvent(userId, input, fetchImpl = globalThis.fetch) {
  const payload = createConnectedEventSchema.parse(input)
  const { account, accessToken } = await resolveUsableAccessToken(userId, payload.provider, fetchImpl)
  if (account.provider === 'GOOGLE') {
    const res = await fetchImpl('https://www.googleapis.com/calendar/v3/calendars/primary/events', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        summary: payload.title,
        description: payload.description,
        start: { dateTime: payload.startIso },
        end: { dateTime: payload.endIso },
      }),
    })
    if (!res.ok) throw new ApiError(502, 'Failed to create Google Calendar event')
    const data = await res.json().catch(() => ({}))
    return { created: true, provider: 'GOOGLE', eventId: data.id || null }
  }

  const res = await fetchImpl('https://graph.microsoft.com/v1.0/me/events', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      subject: payload.title,
      body: { contentType: 'Text', content: payload.description },
      start: { dateTime: payload.startIso, timeZone: 'UTC' },
      end: { dateTime: payload.endIso, timeZone: 'UTC' },
    }),
  })
  if (!res.ok) throw new ApiError(502, 'Failed to create Outlook Calendar event')
  const data = await res.json().catch(() => ({}))
  return { created: true, provider: 'MICROSOFT', eventId: data.id || null }
}
