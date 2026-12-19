import { createHash } from 'node:crypto'
import { getEnv } from '../config/env.js'
import { ApiError } from '../utils/apiError.js'
import { getAllProviderDiagnostics } from './aiRequestManager.js'

const MAX_MODEL_POOL_SIZE = 6
const MAX_DISCOVERED_MODELS = 40
const DISCOVERY_TTL_MS = 5 * 60_000
const DISCOVERY_TIMEOUT_MS = 6_000

const MAINTAINED_ANTHROPIC_MODELS = Object.freeze([
  'claude-sonnet-4-20250514',
  'claude-3-7-sonnet-20250219',
  'claude-3-5-haiku-20241022',
])

export const ALL_PROVIDER_IDS = Object.freeze([
  'openai',
  'groq',
  'gemini',
  'anthropic',
  'deepseek',
  'mistral',
  'openrouter',
  'custom',
])

export const providerDefinitions = {
  openai: {
    id: 'openai',
    label: 'OpenAI',
    apiType: 'openai',
    keyField: 'OPENAI_API_KEY',
    modelField: 'OPENAI_MODEL',
    modelsField: 'OPENAI_MODELS',
    baseURL: undefined,
    discoveryUrl: 'https://api.openai.com/v1/models',
    supportsDiscovery: true,
    defaultModel: 'gpt-4o-mini',
  },
  groq: {
    id: 'groq',
    label: 'Groq',
    apiType: 'openai_compat',
    keyField: 'GROQ_API_KEY',
    modelField: 'GROQ_MODEL',
    modelsField: 'GROQ_MODELS',
    baseURL: 'https://api.groq.com/openai/v1',
    discoveryUrl: 'https://api.groq.com/openai/v1/models',
    supportsDiscovery: true,
    defaultModel: 'openai/gpt-oss-20b',
  },
  gemini: {
    id: 'gemini',
    label: 'Google Gemini',
    apiType: 'gemini_compat',
    keyField: 'GEMINI_API_KEY',
    modelField: 'GEMINI_MODEL',
    modelsField: 'GEMINI_MODELS',
    baseURL: 'https://generativelanguage.googleapis.com/v1beta/openai/',
    discoveryUrl: 'https://generativelanguage.googleapis.com/v1beta/models',
    supportsDiscovery: true,
    defaultModel: 'gemini-3.6-flash',
  },
  anthropic: {
    id: 'anthropic',
    label: 'Anthropic Claude',
    apiType: 'anthropic',
    keyField: 'ANTHROPIC_API_KEY',
    modelField: 'ANTHROPIC_MODEL',
    modelsField: 'ANTHROPIC_MODELS',
    baseURL: 'https://api.anthropic.com',
    discoveryUrl: 'https://api.anthropic.com/v1/models',
    supportsDiscovery: true,
    maintainedModels: MAINTAINED_ANTHROPIC_MODELS,
    defaultModel: 'claude-sonnet-4-20250514',
  },
  deepseek: {
    id: 'deepseek',
    label: 'DeepSeek',
    apiType: 'openai_compat',
    keyField: 'DEEPSEEK_API_KEY',
    modelField: 'DEEPSEEK_MODEL',
    modelsField: 'DEEPSEEK_MODELS',
    baseURL: 'https://api.deepseek.com/v1',
    discoveryUrl: 'https://api.deepseek.com/v1/models',
    supportsDiscovery: true,
    defaultModel: 'deepseek-chat',
  },
  mistral: {
    id: 'mistral',
    label: 'Mistral',
    apiType: 'openai_compat',
    keyField: 'MISTRAL_API_KEY',
    modelField: 'MISTRAL_MODEL',
    modelsField: 'MISTRAL_MODELS',
    baseURL: 'https://api.mistral.ai/v1',
    discoveryUrl: 'https://api.mistral.ai/v1/models',
    supportsDiscovery: true,
    defaultModel: 'mistral-small-latest',
  },
  openrouter: {
    id: 'openrouter',
    label: 'OpenRouter',
    apiType: 'openai_compat',
    keyField: 'OPENROUTER_API_KEY',
    modelField: 'OPENROUTER_MODEL',
    modelsField: 'OPENROUTER_MODELS',
    baseURL: 'https://openrouter.ai/api/v1',
    discoveryUrl: 'https://openrouter.ai/api/v1/models',
    supportsDiscovery: true,
    defaultModel: 'openrouter/auto',
  },
  custom: {
    id: 'custom',
    label: 'Custom Endpoint',
    apiType: 'openai_compat',
    keyField: 'CUSTOM_AI_API_KEY',
    modelField: 'CUSTOM_AI_MODEL',
    modelsField: 'CUSTOM_AI_MODELS',
    baseURLField: 'CUSTOM_AI_BASE_URL',
    supportsDiscovery: true,
    allowsCustomModelIds: true,
    defaultModel: '',
  },
}

const automaticProviderOrder = ['groq', 'gemini', 'openai', 'anthropic', 'deepseek', 'mistral', 'openrouter', 'custom']
const discoveryCache = new Map()
const inFlightDiscovery = new Map()

function credentialFingerprint(env, providerId) {
  const def = providerDefinitions[providerId]
  const key = String(env?.[def.keyField] || '').trim()
  const base = def.baseURLField ? String(env?.[def.baseURLField] || '').trim() : (def.baseURL || '')
  return createHash('sha256').update(`${providerId}:${key}:${base}`).digest('hex').slice(0, 16)
}

export function isProviderConfigured(env, providerId) {
  const def = providerDefinitions[providerId]
  if (!def) return false
  if (providerId === 'custom') {
    return Boolean(String(env?.CUSTOM_AI_BASE_URL || '').trim())
  }
  return Boolean(String(env?.[def.keyField] || '').trim())
}

export function providerLabel(env, providerId) {
  if (providerId === 'custom') {
    const customLabel = String(env?.CUSTOM_AI_LABEL || '').trim()
    return customLabel || 'Custom Endpoint'
  }
  return providerDefinitions[providerId]?.label || providerId
}

export function providerBaseUrl(env, providerId) {
  const def = providerDefinitions[providerId]
  if (!def) return undefined
  if (def.baseURLField) {
    const raw = String(env?.[def.baseURLField] || '').trim().replace(/\/+$/, '')
    return raw || undefined
  }
  return def.baseURL
}

export function configuredModelPool(value, primaryModel, fallbackModel = '') {
  const configured = String(value || '')
    .split(',')
    .map((model) => model.trim())
    .filter(Boolean)
  return [...new Set(configured.length ? configured : [primaryModel, fallbackModel].filter(Boolean))]
    .slice(0, MAX_MODEL_POOL_SIZE)
}

export function inferModelCapabilities(providerId, modelId, rawMeta = null) {
  const id = String(modelId || '').toLowerCase()
  const vision = providerId === 'gemini'
    || providerId === 'anthropic'
    || /\b(?:gpt-4o|gpt-5|gpt-6|vision|vl|pixtral|qwen3\.?\d|gemini|claude)\b/.test(id)
    || Boolean(rawMeta?.architecture?.modality?.includes?.('image'))
  const reasoning = /\b(?:o\d|r1|reasoner|gpt-oss|thinking|claude-3-7|claude-sonnet-4|gemini-2\.5-pro|gemini-3|gpt-5\.6-terra)\b/.test(id)
  const webSearch = (providerId === 'groq' && /^openai\/gpt-oss-\d+b$/i.test(id)) || providerId === 'openai'
  const structuredOutput = providerId !== 'custom' || !id.includes('base')
  const inferredWindow = providerId === 'gemini'
    ? 1_000_000
    : providerId === 'anthropic'
      ? 200_000
      : /(?:gpt-oss|qwen|llama-3|gpt-4o|gpt-5|gpt-6|mistral)/.test(id)
        ? 128_000
        : /(?:deepseek)/.test(id)
          ? 64_000
          : 32_000
  const contextWindow = Number(
    rawMeta?.context_length
    || rawMeta?.inputTokenLimit
    || rawMeta?.top_provider?.context_length
    || 0,
  ) || inferredWindow
  const tier = /\b(?:120b|70b|405b|opus|pro|reasoner|terra|luna|claude-sonnet-4|gpt-5\.6-terra)\b/.test(id)
    ? 'flagship'
    : /\b(?:20b|27b|mini|haiku|flash|small|nano|sol)\b/.test(id)
      ? 'fast'
      : 'balanced'
  return {
    chat: true,
    vision,
    structuredOutput,
    reasoning,
    webSearch,
    contextWindow,
    tier,
  }
}

export function orderModelsForTask(models, providerId, taskProfile = null) {
  if (!Array.isArray(models) || models.length <= 1 || !taskProfile) return models
  const { complexity = 'medium', needsVision = false, primaryLanguage = 'english' } = taskProfile
  const isMultilingualOrTanglish = primaryLanguage && primaryLanguage !== 'english'
  const scored = models.map((modelId, index) => {
    const caps = inferModelCapabilities(providerId, modelId)
    let score = -index
    if (/allam/i.test(modelId)) score -= 60
    if (needsVision) {
      score += caps.vision ? 100 : -50
    }
    if (complexity === 'high' || (isMultilingualOrTanglish && complexity !== 'low')) {
      if (caps.tier === 'flagship') score += 40
      else if (caps.tier === 'balanced') score += 20
      if (caps.reasoning) score += 15
    } else if (complexity === 'low') {
      if (caps.tier === 'fast') score += 30
    }
    return { modelId, score }
  })
  return scored.sort((a, b) => b.score - a.score).map((item) => item.modelId)
}

export function filterDiscoverableChatModels(providerId, rawList = []) {
  const seen = new Set()
  const results = []
  for (const entry of rawList) {
    const rawId = typeof entry === 'string'
      ? entry
      : (entry?.id || entry?.name || '')
    const id = String(rawId).replace(/^models\//, '').trim()
    if (!id || seen.has(id)) continue

    const lower = id.toLowerCase()
    if (providerId === 'openai') {
      const chatLike = /^(?:gpt-|o\d|chatgpt-)/.test(lower)
      const excluded = /(?:whisper|tts|dall-e|embedding|moderation|realtime|audio|transcribe|image|search|diarize|instruct)/.test(lower)
      if (!chatLike || excluded) continue
    } else if (providerId === 'groq') {
      const excluded = /(?:whisper|orpheus|playai|prompt-guard|safeguard|guard|tts)/.test(lower)
      if (excluded) continue
    } else if (providerId === 'gemini') {
      const methods = entry?.supportedGenerationMethods
      if (Array.isArray(methods) && !methods.includes('generateContent')) continue
      const excluded = /(?:tts|embedding|aqa|imagen|veo|image|nano-banana|robotics|computer-use|transcribe|lyria|decision|genie|deep-research|native-audio|-live(?:-|$)|antigravity|omni)/.test(lower)
      if (excluded) continue
    } else if (providerId === 'mistral') {
      if (/(?:embed|moderation|ocr)/.test(lower)) continue
    } else if (providerId === 'deepseek') {
      if (!lower.includes('deepseek')) continue
    }

    seen.add(id)
    results.push({
      id,
      displayName: entry?.display_name || entry?.displayName || entry?.name || id,
      capabilities: inferModelCapabilities(providerId, id, entry),
    })
    if (results.length >= MAX_DISCOVERED_MODELS) break
  }
  return results
}

function envModelsForProvider(env, providerId) {
  const def = providerDefinitions[providerId]
  if (!def) return []
  return configuredModelPool(
    env?.[def.modelsField],
    env?.[def.modelField] || def.defaultModel,
    providerId === 'groq' ? env?.GROQ_FALLBACK_MODEL : '',
  )
}

export async function discoverProviderModels(env, providerId, options = {}) {
  const def = providerDefinitions[providerId]
  if (!def) throw new ApiError(400, 'Unsupported assistant provider')

  const configured = isProviderConfigured(env, providerId)
  if (!configured) {
    return {
      provider: providerId,
      configured: false,
      models: [],
      modelDetails: [],
      discoverySource: 'unconfigured',
      discoveryError: null,
      discoveredAt: null,
    }
  }

  const fp = credentialFingerprint(env, providerId)
  const cacheKey = `${providerId}:${fp}`
  const cached = discoveryCache.get(cacheKey)
  if (!options.forceFetch && cached && cached.expiresAt > Date.now()) {
    return cached.value
  }

  const fetchImpl = options.fetchImpl || globalThis.fetch
  const skipNetwork = (env?.NODE_ENV === 'test' && !options.fetchImpl && !options.forceFetch) || typeof fetchImpl !== 'function'
  if (skipNetwork) {
    const envModels = envModelsForProvider(env, providerId)
    const fallbackModels = envModels.length
      ? envModels
      : (def.maintainedModels ? [...def.maintainedModels] : [])
    const value = {
      provider: providerId,
      configured: true,
      models: fallbackModels,
      modelDetails: fallbackModels.map((id) => ({
        id,
        displayName: id,
        capabilities: inferModelCapabilities(providerId, id),
      })),
      discoverySource: envModels.length ? 'configured_env' : (def.maintainedModels ? 'maintained_catalog' : 'unverified'),
      discoveryError: null,
      discoveredAt: new Date().toISOString(),
    }
    return value
  }

  if (!options.forceFetch && inFlightDiscovery.has(cacheKey)) {
    return inFlightDiscovery.get(cacheKey)
  }

  const runDiscovery = (async () => {
    let discovered = []
    let discoverySource = 'configured_env'
    let discoveryError = null

    try {
      const apiKey = String(env?.[def.keyField] || '').trim()
      const baseURL = providerBaseUrl(env, providerId)
      const url = providerId === 'gemini'
        ? `${def.discoveryUrl}?key=${encodeURIComponent(apiKey)}`
        : providerId === 'custom'
          ? `${baseURL}/models`
          : def.discoveryUrl
      const headers = providerId === 'gemini'
        ? {}
        : providerId === 'anthropic'
          ? { 'x-api-key': apiKey, 'anthropic-version': '2023-06-01' }
          : apiKey
            ? { Authorization: `Bearer ${apiKey}` }
            : {}

      const response = await fetchImpl(url, {
        method: 'GET',
        headers,
        signal: options.signal || AbortSignal.timeout(DISCOVERY_TIMEOUT_MS),
      })

      if (!response.ok) {
        const errText = await response.text().catch(() => '')
        discoveryError = response.status === 401 || response.status === 403
          ? 'API key rejected during model discovery'
          : `Model discovery returned HTTP ${response.status}`
        if (def.maintainedModels?.length && response.status === 404) {
          discovered = filterDiscoverableChatModels(providerId, def.maintainedModels)
          discoverySource = 'maintained_catalog'
          discoveryError = null
        } else if (errText && response.status >= 500) {
          discoveryError = `${providerLabel(env, providerId)} discovery unavailable (HTTP ${response.status})`
        }
      } else {
        const json = await response.json()
        const rawList = Array.isArray(json?.data)
          ? json.data
          : Array.isArray(json?.models)
            ? json.models
            : []
        discovered = filterDiscoverableChatModels(providerId, rawList)
        discoverySource = 'live_api'
      }
    } catch (error) {
      discoveryError = error?.name === 'TimeoutError'
        ? 'Model discovery timed out'
        : 'Could not reach model list endpoint'
      if (def.maintainedModels?.length) {
        discovered = filterDiscoverableChatModels(providerId, def.maintainedModels)
        discoverySource = 'maintained_catalog'
      }
    }

    const envList = envModelsForProvider(env, providerId)
    const primaryConfigured = String(env?.[def.modelField] || '').trim()
    let mergedDetails = [...discovered]

    if (discoverySource === 'live_api' && mergedDetails.length > 0) {
      const liveSet = new Set(mergedDetails.map((item) => item.id))
      if (primaryConfigured && liveSet.has(primaryConfigured)) {
        const primaryItem = mergedDetails.find((item) => item.id === primaryConfigured)
        mergedDetails = [primaryItem, ...mergedDetails.filter((item) => item.id !== primaryConfigured)]
      }
    } else if (mergedDetails.length === 0 && !discoveryError) {
      mergedDetails = envList.map((id) => ({
        id,
        displayName: id,
        capabilities: inferModelCapabilities(providerId, id),
      }))
    } else if (mergedDetails.length === 0 && envList.length > 0 && discoveryError && !/rejected/i.test(discoveryError)) {
      mergedDetails = envList.map((id) => ({
        id,
        displayName: id,
        capabilities: inferModelCapabilities(providerId, id),
      }))
      discoverySource = 'configured_env'
    }

    const value = {
      provider: providerId,
      configured: true,
      models: mergedDetails.map((item) => item.id),
      modelDetails: mergedDetails,
      discoverySource,
      discoveryError,
      discoveredAt: new Date().toISOString(),
    }
    discoveryCache.set(cacheKey, {
      expiresAt: Date.now() + DISCOVERY_TTL_MS,
      value,
    })
    return value
  })()

  inFlightDiscovery.set(cacheKey, runDiscovery)
  try {
    return await runDiscovery
  } finally {
    if (inFlightDiscovery.get(cacheKey) === runDiscovery) {
      inFlightDiscovery.delete(cacheKey)
    }
  }
}

export async function refreshAllProviderCatalogues(env = getEnv(), options = {}) {
  const configuredIds = ALL_PROVIDER_IDS.filter((id) => isProviderConfigured(env, id))
  await Promise.allSettled(configuredIds.map((id) => discoverProviderModels(env, id, options)))
  return buildProviderCatalog(env)
}

export function buildProviderCatalog(env = getEnv()) {
  const diagnostics = getAllProviderDiagnostics()
  return ALL_PROVIDER_IDS.map((id) => {
    const def = providerDefinitions[id]
    const configured = isProviderConfigured(env, id)
    if (!configured) {
      return {
        id,
        label: providerLabel(env, id),
        configured: false,
        unavailableReason: id === 'custom' ? 'Base URL not configured' : 'API key not configured',
        discoverySource: 'unconfigured',
        discoveryError: null,
        discoveredAt: null,
        allowsCustomModelIds: Boolean(def.allowsCustomModelIds),
        models: [],
        modelDetails: [],
        diagnostic: diagnostics[id] || null,
      }
    }

    const fp = credentialFingerprint(env, id)
    const cached = discoveryCache.get(`${id}:${fp}`)?.value
    const envModels = envModelsForProvider(env, id)
    const fallbackModels = envModels.length
      ? envModels
      : (def.maintainedModels ? [...def.maintainedModels] : [])
    const models = cached ? cached.models : fallbackModels
    const modelDetails = cached
      ? cached.modelDetails
      : fallbackModels.map((modelId) => ({
        id: modelId,
        displayName: modelId,
        capabilities: inferModelCapabilities(id, modelId),
      }))

    return {
      id,
      label: providerLabel(env, id),
      configured: true,
      unavailableReason: null,
      discoverySource: cached?.discoverySource || (envModels.length ? 'configured_env' : 'maintained_catalog'),
      discoveryError: cached?.discoveryError || null,
      discoveredAt: cached?.discoveredAt || null,
      allowsCustomModelIds: Boolean(def.allowsCustomModelIds),
      models,
      modelDetails,
      diagnostic: diagnostics[id] || null,
    }
  })
}

export function resolveProviderConfig(env, requestedProvider = 'auto', requestedModel = null, taskProfile = null) {
  const provider = requestedProvider === 'auto' ? env.ASSISTANT_PROVIDER : requestedProvider
  const definition = providerDefinitions[provider]
  if (!definition) throw new ApiError(400, 'Unsupported assistant provider')

  const fp = credentialFingerprint(env, provider)
  const cached = discoveryCache.get(`${provider}:${fp}`)?.value
  const envModels = envModelsForProvider(env, provider)
  const knownModels = cached?.models?.length
    ? [...new Set([...cached.models, ...envModels])]
    : envModels

  if (requestedModel && !definition.allowsCustomModelIds && !knownModels.includes(requestedModel)) {
    throw new ApiError(400, 'Unsupported assistant model selection')
  }

  const primaryDefault = String(env?.[definition.modelField] || definition.defaultModel || '').trim()
  const orderedDefault = knownModels.includes(primaryDefault)
    ? [primaryDefault, ...knownModels.filter((m) => m !== primaryDefault)]
    : (knownModels.length ? knownModels : (primaryDefault ? [primaryDefault] : []))

  const models = requestedModel
    ? [requestedModel]
    : orderModelsForTask(orderedDefault.slice(0, MAX_MODEL_POOL_SIZE), provider, taskProfile)

  const selectedModel = models[0] || definition.defaultModel || 'model'
  return {
    provider,
    apiType: definition.apiType,
    label: providerLabel(env, provider),
    apiKey: provider === 'custom' ? (env?.[definition.keyField] || 'custom-endpoint') : env?.[definition.keyField],
    configured: isProviderConfigured(env, provider),
    model: selectedModel,
    models,
    capabilities: inferModelCapabilities(provider, selectedModel),
    liveModels: provider === 'groq'
      ? models.filter((model) => /^openai\/gpt-oss-\d+b$/i.test(model))
      : provider === 'openai' ? models : [],
    baseURL: providerBaseUrl(env, provider),
  }
}

export function resolveProviderSequence(env, requestedProvider = 'auto', requestedModel = null, taskProfile = null) {
  if (requestedProvider !== 'auto') {
    return [resolveProviderConfig(env, requestedProvider, requestedModel, taskProfile)]
  }
  if (requestedModel) throw new ApiError(400, 'Choose a provider when selecting a specific model')

  const providerIds = [...new Set([env.ASSISTANT_PROVIDER, ...automaticProviderOrder])]
  const configured = providerIds
    .filter((provider) => isProviderConfigured(env, provider))
    .map((provider) => resolveProviderConfig(env, provider, null, taskProfile))

  if (taskProfile?.needsVision && configured.length > 1) {
    configured.sort((a, b) => {
      const aVision = a.models.some((m) => inferModelCapabilities(a.provider, m).vision) ? 1 : 0
      const bVision = b.models.some((m) => inferModelCapabilities(b.provider, m).vision) ? 1 : 0
      return bVision - aVision
    })
  }

  return configured.length
    ? configured
    : [resolveProviderConfig(env, 'auto', null, taskProfile)]
}

export async function requestAnthropicStructuredProposal({
  apiKey,
  baseURL = 'https://api.anthropic.com',
  model,
  instructions,
  history,
  maxOutputTokens = 1400,
  jsonInstruction,
  modelProposalSchema,
  normalizeRawProposal,
  signal,
  fetchImpl = globalThis.fetch,
}) {
  const endpoint = `${String(baseURL).replace(/\/+$/, '')}/v1/messages`
  const messages = (Array.isArray(history) ? history : []).map((item) => ({
    role: item?.role === 'assistant' ? 'assistant' : 'user',
    content: String(item?.content || ''),
  }))
  const response = await fetchImpl(endpoint, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      'x-api-key': apiKey,
      'anthropic-version': '2023-06-01',
    },
    body: JSON.stringify({
      model,
      max_tokens: maxOutputTokens,
      system: `${instructions}\n\n${jsonInstruction}`,
      messages: messages.length ? messages : [{ role: 'user', content: 'Hello' }],
      temperature: 0.2,
    }),
    signal,
  })
  if (!response.ok) {
    const bodyText = await response.text().catch(() => '')
    const err = new Error(`Anthropic API error HTTP ${response.status}: ${bodyText.slice(0, 180)}`)
    err.status = response.status
    err.headers = { 'retry-after': response.headers.get('retry-after') }
    throw err
  }
  const data = await response.json()
  const rawText = Array.isArray(data?.content)
    ? data.content.filter((b) => b?.type === 'text').map((b) => b.text).join('\n').trim()
    : ''
  if (!rawText) throw new ApiError(502, 'The AI response was empty')
  const jsonStart = rawText.indexOf('{')
  const jsonEnd = rawText.lastIndexOf('}')
  const candidate = jsonStart >= 0 && jsonEnd > jsonStart ? rawText.slice(jsonStart, jsonEnd + 1) : rawText
  try {
    return modelProposalSchema.parse(normalizeRawProposal(JSON.parse(candidate)))
  } catch {
    throw new ApiError(502, 'The AI response could not be validated')
  }
}

export function resetDiscoveryCacheForTests() {
  discoveryCache.clear()
  inFlightDiscovery.clear()
}
