import crypto from 'node:crypto'

const providerDiagnostics = new Map()
const providerQueues = new Map()

function sleep(delayMs, signal) {
  if (!delayMs || delayMs <= 0) return Promise.resolve()
  if (signal?.aborted) {
    const err = new Error('Request cancelled')
    err.name = 'AbortError'
    return Promise.reject(err)
  }
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      signal?.removeEventListener?.('abort', onAbort)
      resolve()
    }, delayMs)
    function onAbort() {
      clearTimeout(timer)
      const err = new Error('Request cancelled')
      err.name = 'AbortError'
      reject(err)
    }
    signal?.addEventListener?.('abort', onAbort, { once: true })
  })
}

export function createRequestId() {
  return `req_${crypto.randomUUID().slice(0, 12)}`
}

export function isAbortError(error, signal) {
  return Boolean(
    signal?.aborted
    || error?.name === 'AbortError'
    || error?.name === 'APIUserAbortError'
    || error?.code === 'ERR_CANCELED',
  )
}

export function parseRetryAfterMs(error) {
  const headers = error?.headers
  const raw = typeof headers?.get === 'function'
    ? headers.get('retry-after')
    : (headers?.['retry-after'] ?? headers?.['Retry-After'])
  if (raw !== undefined && raw !== null && raw !== '') {
    const numeric = Number(raw)
    if (Number.isFinite(numeric) && numeric >= 0) {
      return Math.min(30_000, Math.round(numeric * 1000))
    }
    const timestamp = Date.parse(String(raw))
    if (Number.isFinite(timestamp)) {
      return Math.min(30_000, Math.max(0, timestamp - Date.now()))
    }
  }
  return 0
}

export function isDailyOrBillingQuotaError(error) {
  const code = String(error?.code || error?.error?.code || '').toLowerCase()
  const message = String(error?.message || error?.error?.message || '').toLowerCase()
  return code === 'insufficient_quota'
    || code === 'billing_hard_limit_reached'
    || code === 'credit_balance_exhausted'
    || /\b(?:rpd|tpd|requests per day|tokens per day|daily limit|exceeded your current quota|no credits|credits remaining|credit balance|billing)\b/.test(message)
}

export function isRetryableProviderError(error) {
  if (!error || isAbortError(error)) return false
  if (isDailyOrBillingQuotaError(error)) return false
  const status = Number(error?.status || 0)
  if ([400, 401, 403, 404, 422].includes(status)) return false
  if ([408, 409, 429, 500, 502, 503, 504].includes(status)) return true
  const code = String(error?.code || '').toUpperCase()
  return ['ETIMEDOUT', 'ECONNRESET', 'ECONNABORTED', 'ENOTFOUND', 'EAI_AGAIN', 'UND_ERR_CONNECT_TIMEOUT'].includes(code)
}

export function computeBackoffMs(attempt, baseMs = 500, retryAfterMs = 0, jitterFactor = 0.25) {
  const exp = baseMs * (2 ** Math.max(0, attempt))
  const capped = Math.min(12_000, Math.max(exp, retryAfterMs))
  const jitter = Math.round(capped * jitterFactor * Math.random())
  return Math.min(15_000, capped + jitter)
}

function queueState(provider) {
  const key = String(provider || 'default').toLowerCase()
  if (!providerQueues.has(key)) {
    providerQueues.set(key, { active: 0, waiters: [] })
  }
  return providerQueues.get(key)
}

export async function withProviderConcurrency(provider, maxConcurrency, task, signal) {
  const limit = Math.max(1, Number(maxConcurrency || 2))
  const state = queueState(provider)
  if (signal?.aborted) {
    const err = new Error('Request cancelled')
    err.name = 'AbortError'
    throw err
  }
  if (state.active >= limit) {
    await new Promise((resolve, reject) => {
      const waiter = { resolve, reject, onAbort: null }
      if (signal) {
        waiter.onAbort = () => {
          const idx = state.waiters.indexOf(waiter)
          if (idx >= 0) state.waiters.splice(idx, 1)
          const err = new Error('Request cancelled')
          err.name = 'AbortError'
          reject(err)
        }
        signal.addEventListener('abort', waiter.onAbort, { once: true })
      }
      state.waiters.push(waiter)
    })
  }
  state.active += 1
  try {
    return await task()
  } finally {
    state.active = Math.max(0, state.active - 1)
    while (state.waiters.length > 0 && state.active < limit) {
      const next = state.waiters.shift()
      if (next.onAbort && signal) signal.removeEventListener('abort', next.onAbort)
      next.resolve()
      break
    }
  }
}

export function classifyDetailedProviderError(error, model = '', provider = 'openai') {
  const status = Number(error?.status || 0)
  const code = String(error?.code || error?.error?.code || '').toLowerCase()
  if (isAbortError(error)) {
    return { category: 'cancelled', retryable: false, status: 499, safeMessage: 'Request cancelled.' }
  }
  if (status === 401 || status === 403 || code === 'invalid_api_key') {
    return {
      category: 'authentication',
      retryable: false,
      status,
      safeMessage: `Invalid or unauthorized API key for ${provider}.`,
    }
  }
  if (isDailyOrBillingQuotaError(error)) {
    return {
      category: 'quota',
      retryable: false,
      status: 429,
      safeMessage: `${provider} quota or billing limit exhausted.`,
    }
  }
  if (status === 429) {
    return {
      category: 'rate_limit',
      retryable: true,
      status: 429,
      safeMessage: `${provider} rate limit reached${model ? ` for ${model}` : ''}.`,
    }
  }
  if (status === 404 || code === 'model_not_found') {
    return {
      category: 'unsupported_model',
      retryable: false,
      status: 404,
      safeMessage: `Unsupported or unavailable model${model ? `: ${model}` : ''}.`,
    }
  }
  if (status === 408 || status === 504 || String(error?.code || '').includes('TIMEOUT')) {
    return {
      category: 'timeout',
      retryable: true,
      status: status || 504,
      safeMessage: `${provider} request timed out.`,
    }
  }
  if (!status || ['ENOTFOUND', 'ECONNREFUSED', 'ECONNRESET', 'EAI_AGAIN'].includes(String(error?.code || '').toUpperCase())) {
    return {
      category: 'network',
      retryable: true,
      status: 503,
      safeMessage: `Could not reach ${provider}. Check network connection.`,
    }
  }
  return {
    category: 'provider_unavailable',
    retryable: status >= 500,
    status: status || 502,
    safeMessage: `${provider} is temporarily unavailable.`,
  }
}

export function recordProviderDiagnostic(provider, entry = {}) {
  const key = String(provider || 'unknown').toLowerCase()
  const prev = providerDiagnostics.get(key) || {}
  const next = {
    provider: key,
    state: entry.state || prev.state || 'configured',
    issue: entry.issue ?? null,
    model: entry.model || prev.model || null,
    lastRequestId: entry.requestId || prev.lastRequestId || null,
    lastLatencyMs: entry.latencyMs ?? prev.lastLatencyMs ?? null,
    lastErrorMessage: entry.errorMessage ?? null,
    lastErrorCode: entry.errorCode ?? null,
    cooldownUntil: entry.cooldownUntil ?? prev.cooldownUntil ?? null,
    updatedAt: new Date().toISOString(),
  }
  providerDiagnostics.set(key, next)
  return next
}

export function getProviderDiagnostic(provider) {
  return providerDiagnostics.get(String(provider || '').toLowerCase()) || null
}

export function getAllProviderDiagnostics() {
  return Object.fromEntries([...providerDiagnostics.entries()])
}

export function resetProviderDiagnostics() {
  providerDiagnostics.clear()
}

export async function withProviderControl(options, executor) {
  const {
    provider = 'openai',
    model = '',
    operation = 'completion',
    maxConcurrency = 2,
    maxRetries = 1,
    baseBackoffMs = 500,
    maxRetryWaitMs = 5_000,
    signal,
    wait = sleep,
  } = options || {}

  const requestId = createRequestId()
  return withProviderConcurrency(provider, maxConcurrency, async () => {
    let lastError
    const startedAt = Date.now()
    for (let attempt = 0; attempt <= maxRetries; attempt += 1) {
      if (isAbortError(null, signal)) {
        const abortErr = new Error('Request cancelled')
        abortErr.name = 'AbortError'
        throw abortErr
      }
      try {
        const result = await executor({ requestId, attempt, signal })
        recordProviderDiagnostic(provider, {
          state: 'ready',
          issue: null,
          model,
          requestId,
          latencyMs: Date.now() - startedAt,
          errorMessage: null,
          errorCode: null,
          cooldownUntil: null,
        })
        return { value: result, requestId, latencyMs: Date.now() - startedAt }
      } catch (error) {
        lastError = error
        if (isAbortError(error, signal)) throw error
        const retryAfterMs = parseRetryAfterMs(error)
        const classified = classifyDetailedProviderError(error, model, provider)
        const cooldownMs = classified.category === 'rate_limit'
          ? Math.max(retryAfterMs || 2_000, 1_500)
          : 0
        recordProviderDiagnostic(provider, {
          state: classified.category === 'authentication' || classified.category === 'quota' ? 'unavailable' : 'limited',
          issue: classified.category,
          model,
          requestId,
          latencyMs: Date.now() - startedAt,
          errorMessage: classified.safeMessage,
          errorCode: String(error?.status || error?.code || ''),
          cooldownUntil: cooldownMs ? Date.now() + cooldownMs : null,
        })
        const canRetry = attempt < maxRetries && isRetryableProviderError(error)
        if (!canRetry) break
        const delayMs = computeBackoffMs(attempt, baseBackoffMs, retryAfterMs)
        if (delayMs > maxRetryWaitMs) break
        await wait(delayMs, signal)
      }
    }
    if (lastError && typeof lastError === 'object') {
      try {
        lastError.mymateRequestId = requestId
        lastError.mymateOperation = operation
      } catch {
        // Ignore frozen error objects
      }
    }
    throw lastError
  }, signal)
}
