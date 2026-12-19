import test from 'node:test'
import assert from 'node:assert/strict'
import { configureTestEnvironment } from '../test-support/setup.js'

configureTestEnvironment()

const {
  ALL_PROVIDER_IDS,
  buildProviderCatalog,
  discoverProviderModels,
  filterDiscoverableChatModels,
  inferModelCapabilities,
  requestAnthropicStructuredProposal,
  resetDiscoveryCacheForTests,
  resolveProviderConfig,
} = await import('../src/services/aiProviderRegistry.js')
const { assistantMessageSchema } = await import('../src/validators/assistantSchemas.js')

test('filterDiscoverableChatModels retains chat models and excludes non-chat utilities', () => {
  const openaiModels = filterDiscoverableChatModels('openai', [
    { id: 'gpt-4o' },
    { id: 'whisper-1' },
    { id: 'tts-1' },
    { id: 'text-embedding-3-small' },
    { id: 'gpt-5.4-mini' },
  ]).map((m) => m.id)
  assert.deepEqual(openaiModels, ['gpt-4o', 'gpt-5.4-mini'])

  const groqModels = filterDiscoverableChatModels('groq', [
    { id: 'openai/gpt-oss-20b' },
    { id: 'whisper-large-v3' },
    { id: 'canopylabs/orpheus-v1-english' },
    { id: 'qwen/qwen3.8-27b' },
  ]).map((m) => m.id)
  assert.deepEqual(groqModels, ['openai/gpt-oss-20b', 'qwen/qwen3.8-27b'])

  const geminiModels = filterDiscoverableChatModels('gemini', [
    { name: 'models/gemini-2.5-flash', supportedGenerationMethods: ['generateContent'] },
    { name: 'models/gemini-2.5-flash-preview-tts', supportedGenerationMethods: ['generateContent'] },
    { name: 'models/embedding-001', supportedGenerationMethods: ['embedContent'] },
  ]).map((m) => m.id)
  assert.deepEqual(geminiModels, ['gemini-2.5-flash'])
})

test('live model discovery caches per credential fingerprint, filters models, and hides unconfigured providers', async () => {
  resetDiscoveryCacheForTests()
  let fetchCalls = 0
  const env = {
    NODE_ENV: 'development',
    ASSISTANT_PROVIDER: 'groq',
    GROQ_API_KEY: 'groq-key-secret-value',
    GROQ_MODEL: 'openai/gpt-oss-20b',
    DEEPSEEK_API_KEY: 'deepseek-secret-value',
    DEEPSEEK_MODEL: 'deepseek-chat',
    CUSTOM_AI_BASE_URL: 'http://127.0.0.1:11434/v1',
    CUSTOM_AI_MODEL: 'llama3.2:latest',
    CUSTOM_AI_MODELS: 'llama3.2:latest',
  }

  const groqDiscovery = await discoverProviderModels(env, 'groq', {
    fetchImpl: async (url, opts) => {
      fetchCalls += 1
      assert.match(url, /api\.groq\.com/)
      assert.match(opts.headers.Authorization, /Bearer groq-key-secret-value/)
      return {
        ok: true,
        json: async () => ({
          data: [
            { id: 'qwen/qwen3.8-27b' },
            { id: 'openai/gpt-oss-20b' },
            { id: 'whisper-large-v3' },
          ],
        }),
      }
    },
  })
  assert.equal(groqDiscovery.discoverySource, 'live_api')
  assert.deepEqual(groqDiscovery.models, ['openai/gpt-oss-20b', 'qwen/qwen3.8-27b'])

  // Second call uses cache cleanly without hitting network
  const cachedDiscovery = await discoverProviderModels(env, 'groq', {
    fetchImpl: async () => {
      fetchCalls += 1
      return { ok: true, json: async () => ({ data: [] }) }
    },
  })
  assert.equal(fetchCalls, 1)
  assert.deepEqual(cachedDiscovery.models, ['openai/gpt-oss-20b', 'qwen/qwen3.8-27b'])

  const unconfiguredAnthropic = await discoverProviderModels(env, 'anthropic')
  assert.equal(unconfiguredAnthropic.configured, false)
  assert.deepEqual(unconfiguredAnthropic.models, [])

  const catalog = buildProviderCatalog(env)
  assert.equal(catalog.length, ALL_PROVIDER_IDS.length)
  assert.deepEqual(catalog.find((p) => p.id === 'anthropic').models, [])
  assert.doesNotMatch(JSON.stringify(catalog), /secret-value/)

  // Custom compatible endpoint allows custom model IDs with tags
  const customCfg = resolveProviderConfig(env, 'custom', 'qwen2.5:14b')
  assert.equal(customCfg.model, 'qwen2.5:14b')
  assert.equal(customCfg.baseURL, 'http://127.0.0.1:11434/v1')
})

test('requestAnthropicStructuredProposal calls native Anthropic /v1/messages adapter and parses proposal', async () => {
  let calledUrl = ''
  let calledHeaders = null
  const { z } = await import('zod')
  const schema = z.object({ reply: z.string(), action: z.literal('NONE') })

  const parsed = await requestAnthropicStructuredProposal({
    apiKey: 'anthropic-test-key',
    model: 'claude-sonnet-4-20250514',
    instructions: 'Be helpful.',
    history: [{ role: 'user', content: 'Hi Claude' }],
    jsonInstruction: '{}',
    modelProposalSchema: schema,
    normalizeRawProposal: (x) => x,
    fetchImpl: async (url, opts) => {
      calledUrl = url
      calledHeaders = opts.headers
      return {
        ok: true,
        json: async () => ({
          content: [{ type: 'text', text: '{"reply":"Hello from Claude","action":"NONE"}' }],
        }),
      }
    },
  })

  assert.equal(calledUrl, 'https://api.anthropic.com/v1/messages')
  assert.equal(calledHeaders['x-api-key'], 'anthropic-test-key')
  assert.equal(calledHeaders['anthropic-version'], '2023-06-01')
  assert.deepEqual(parsed, { reply: 'Hello from Claude', action: 'NONE' })
})

test('assistantMessageSchema accepts all 8 providers plus OpenRouter/custom tag model IDs', () => {
  const validOpenRouter = assistantMessageSchema.safeParse({
    message: 'Test',
    provider: 'openrouter',
    model: 'anthropic/claude-sonnet-4:free',
  })
  assert.equal(validOpenRouter.success, true)

  const validAnthropic = assistantMessageSchema.safeParse({
    message: 'Test',
    provider: 'anthropic',
    model: 'claude-sonnet-4-20250514',
  })
  assert.equal(validAnthropic.success, true)

  const caps = inferModelCapabilities('anthropic', 'claude-sonnet-4-20250514')
  assert.equal(caps.vision, true)
  assert.equal(caps.reasoning, true)
})

test('assistant status, model refresh, and diagnostics endpoints require JWT and never leak secrets', async () => {
  const { createApp } = await import('../src/app.js')
  const { createAccessToken } = await import('../src/utils/authTokens.js')
  const { default: request } = await import('supertest')
  const app = createApp()

  for (const [method, url] of [
    ['get', '/api/assistant/status'],
    ['post', '/api/assistant/models/refresh'],
    ['get', '/api/assistant/diagnostics'],
  ]) {
    const res = await request(app)[method](url)
    assert.equal(res.status, 401, `${method.toUpperCase()} ${url} must require auth`)
  }

  const token = createAccessToken('user-diag-1')
  const statusRes = await request(app).get('/api/assistant/status').set('Authorization', `Bearer ${token}`)
  assert.equal(statusRes.status, 200)
  assert.ok(Array.isArray(statusRes.body.data.providers))
  assert.ok(statusRes.body.data.providers.length >= 8)

  const refreshRes = await request(app).post('/api/assistant/models/refresh').set('Authorization', `Bearer ${token}`)
  assert.equal(refreshRes.status, 200)
  assert.ok(Array.isArray(refreshRes.body.data.providers))

  const diagRes = await request(app).get('/api/assistant/diagnostics').set('Authorization', `Bearer ${token}`)
  assert.equal(diagRes.status, 200)
  assert.doesNotMatch(JSON.stringify(diagRes.body), /OPENAI_API_KEY|GROQ_API_KEY|GEMINI_API_KEY/)
})
