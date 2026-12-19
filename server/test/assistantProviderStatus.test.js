import test from 'node:test'
import assert from 'node:assert/strict'
import { configureTestEnvironment } from '../test-support/setup.js'

configureTestEnvironment()
const {
  answerWithLiveSearch,
  assistantProviderCatalog,
  assistantProviderConfig,
  assistantProviderSequence,
  assistantRequestProfile,
  canUseFallbackModel,
  classifyProviderError,
  configuredModelPool,
  directPublicPersonImageReply,
  getAssistantStatus,
  isDailyQuotaError,
  liveSearchCacheKey,
  lookupPublicPersonImage,
  providerRetryDelayMs,
  publicPersonQuery,
  requestStructuredProposal,
  requestWithModelFallback,
  requiresLiveSearch,
} = await import('../src/services/assistantService.js')

test('assistant status reports when no server-side API key is configured', () => {
  const status = getAssistantStatus()
  assert.equal(status.provider, 'openai')
  assert.equal(status.mode, 'local')
  assert.equal(status.issue, 'not_configured')
  assert.equal(status.model, 'gpt-5.6-sol')
  assert.ok(status.providers.length >= 8)
  assert.equal(status.providers.find((provider) => provider.id === 'gemini').configured, false)
  assert.deepEqual(status.providers.find((provider) => provider.id === 'gemini').models, [])
  assert.equal(status.voice.customVoiceConfigured, false)
})

test('provider catalog exposes only approved models and never server keys', () => {
  const env = {
    ASSISTANT_PROVIDER: 'groq',
    OPENAI_API_KEY: 'openai-secret',
    OPENAI_MODEL: 'gpt-5.6-sol',
    OPENAI_MODELS: 'gpt-5.6-sol,gpt-5.6-terra',
    GROQ_API_KEY: 'groq-secret',
    GROQ_MODEL: 'openai/gpt-oss-20b',
    GROQ_FALLBACK_MODEL: 'openai/gpt-oss-120b',
    GROQ_MODELS: 'openai/gpt-oss-20b,openai/gpt-oss-120b',
    GEMINI_API_KEY: '',
    GEMINI_MODEL: 'gemini-3.6-flash',
    GEMINI_MODELS: 'gemini-3.6-flash',
  }
  const catalog = assistantProviderCatalog(env)
  assert.deepEqual(catalog.find((provider) => provider.id === 'openai').models, [
    'gpt-5.6-sol',
    'gpt-5.6-terra',
  ])
  assert.equal(catalog.find((provider) => provider.id === 'gemini').configured, false)
  assert.doesNotMatch(JSON.stringify(catalog), /secret/)

  const pinned = assistantProviderConfig(env, 'openai', 'gpt-5.6-terra')
  assert.deepEqual(pinned.models, ['gpt-5.6-terra'])
  assert.throws(
    () => assistantProviderConfig(env, 'openai', 'unapproved-model'),
    /Unsupported assistant model selection/,
  )
})

test('automatic provider selection tries the default first and then configured backups', () => {
  const env = {
    ASSISTANT_PROVIDER: 'openai',
    OPENAI_API_KEY: 'openai-secret',
    OPENAI_MODEL: 'gpt-5.6-sol',
    OPENAI_MODELS: 'gpt-5.6-sol',
    GROQ_API_KEY: 'groq-secret',
    GROQ_MODEL: 'openai/gpt-oss-20b',
    GROQ_FALLBACK_MODEL: 'openai/gpt-oss-120b',
    GROQ_MODELS: 'openai/gpt-oss-20b,openai/gpt-oss-120b',
    GEMINI_API_KEY: 'gemini-secret',
    GEMINI_MODEL: 'gemini-3.6-flash',
    GEMINI_MODELS: 'gemini-3.6-flash',
  }
  assert.deepEqual(
    assistantProviderSequence(env).map((config) => config.provider),
    ['openai', 'groq', 'gemini'],
  )
  assert.deepEqual(
    assistantProviderSequence({ ...env, OPENAI_API_KEY: '' }).map((config) => config.provider),
    ['groq', 'gemini'],
  )
  assert.deepEqual(
    assistantProviderSequence(env, 'gemini', 'gemini-3.6-flash').map((config) => config.provider),
    ['gemini'],
  )
})

test('quota failures are converted to a safe client-facing status', () => {
  const status = classifyProviderError({ status: 429, code: 'insufficient_quota', message: 'internal provider details' }, 'gpt-5.6-sol')
  assert.equal(status.issue, 'quota')
  assert.equal(status.mode, 'local')
  assert.match(status.message, /billing or credits/i)
  assert.doesNotMatch(status.message, /internal provider details/i)
})

test('authentication and transient rate limits remain distinguishable', () => {
  assert.equal(classifyProviderError({ status: 401 }, 'gpt-5.6-sol').issue, 'authentication')
  assert.equal(classifyProviderError({ status: 429 }, 'gpt-5.6-sol').issue, 'rate_limit')
  assert.equal(
    classifyProviderError({ status: 429, message: 'tokens per day limit reached' }, 'openai/gpt-oss-20b', 'groq').issue,
    'quota',
  )
})

test('Groq failures expose provider-safe status without leaking diagnostics', () => {
  const status = classifyProviderError(
    { status: 401, message: 'secret upstream diagnostic' },
    'openai/gpt-oss-120b',
    'groq',
  )
  assert.equal(status.provider, 'groq')
  assert.equal(status.issue, 'authentication')
  assert.match(status.message, /Groq API key/i)
  assert.doesNotMatch(status.message, /secret upstream diagnostic/i)
})

test('the normal Groq chat profile favors low-latency concise answers', () => {
  assert.deepEqual(assistantRequestProfile('groq'), {
    maxOutputTokens: 1100,
    reasoning: { effort: 'low' },
  })
  assert.equal(assistantRequestProfile('groq', true).maxOutputTokens, 2400)
  assert.equal(assistantRequestProfile('openai').reasoning, undefined)
})

test('configured model pools are ordered, deduplicated, bounded, and backward compatible', () => {
  assert.deepEqual(
    configuredModelPool(
      'openai/gpt-oss-20b, openai/gpt-oss-120b, openai/gpt-oss-20b, qwen/qwen3.6-27b',
      'legacy-primary',
      'legacy-fallback',
    ),
    ['openai/gpt-oss-20b', 'openai/gpt-oss-120b', 'qwen/qwen3.6-27b'],
  )
  assert.deepEqual(
    configuredModelPool('', 'legacy-primary', 'legacy-fallback'),
    ['legacy-primary', 'legacy-fallback'],
  )
  assert.equal(configuredModelPool('a,b,c,d,e,f,g', 'legacy').length, 6)
})

test('current affairs and live sports questions use web search without routing mutations through it', () => {
  assert.equal(requiresLiveSearch('What are the latest Tamil Nadu political updates?'), true)
  assert.equal(requiresLiveSearch('What is the IPL score today?'), true)
  assert.equal(requiresLiveSearch('Who is the current prime minister of India?'), true)
  assert.equal(requiresLiveSearch('hardic pandiya'), true)
  assert.equal(requiresLiveSearch('Give the exact Aathichoodi verse and meaning'), true)
  assert.equal(requiresLiveSearch('ஆத்திசூடி பாடலின் சரியான பொருள் என்ன?'), true)
  assert.equal(requiresLiveSearch('Explain a JavaScript closure'), false)
  assert.equal(requiresLiveSearch('Remind me about the IPL match tomorrow at 7 PM'), false)
})

test('public person prompts are recognized without treating ordinary topics as people', () => {
  assert.equal(publicPersonQuery('hardic pandiya'), 'hardic pandiya')
  assert.equal(publicPersonQuery('Show me a photo of A P J Abdul Kalam'), 'A P J Abdul Kalam')
  assert.equal(publicPersonQuery('Virat Kohli image'), 'Virat Kohli')
  assert.equal(publicPersonQuery('show me Vijay photo'), 'Vijay')
  assert.equal(publicPersonQuery('Can you please give me a picture of Serena Williams?'), 'Serena Williams')
  assert.equal(publicPersonQuery('I want an image of A R Rahman'), 'A R Rahman')
  assert.equal(publicPersonQuery('Explain React hooks'), null)
  assert.equal(publicPersonQuery('Latest Tamil Nadu politics'), null)
  assert.equal(publicPersonQuery('oops'), null)
  assert.equal(publicPersonQuery('java'), null)
  assert.equal(requiresLiveSearch('oops'), false)
  assert.equal(requiresLiveSearch('java oops concepts'), false)
})

test('public person photos accept only human results from trusted Wikimedia URLs', async () => {
  const image = await lookupPublicPersonImage('hardic pandiya', async () => ({
    ok: true,
    json: async () => ({
      query: {
        pages: [{
          index: 1,
          title: 'Hardik Pandya',
          canonicalurl: 'https://en.wikipedia.org/wiki/Hardik_Pandya',
          thumbnail: { source: 'https://upload.wikimedia.org/wikipedia/commons/hardik.jpg' },
          terms: { description: ['Indian cricketer'] },
        }],
      },
    }),
  }))
  assert.deepEqual(image, {
    title: 'Hardik Pandya',
    description: 'Indian cricketer',
    imageUrl: 'https://upload.wikimedia.org/wikipedia/commons/hardik.jpg',
    pageUrl: 'https://en.wikipedia.org/wiki/Hardik_Pandya',
  })

  const wrongPerson = await lookupPublicPersonImage('hardic pandiya', async () => ({
    ok: true,
    json: async () => ({
      query: {
        pages: [{
          title: 'Goundamani',
          canonicalurl: 'https://en.wikipedia.org/wiki/Goundamani',
          thumbnail: { source: 'https://upload.wikimedia.org/wikipedia/commons/goundamani.jpg' },
          terms: { description: ['Indian actor'] },
        }],
      },
    }),
  }))
  assert.equal(wrongPerson, null)

  const untrusted = await lookupPublicPersonImage('hardic pandiya', async () => ({
    ok: true,
    json: async () => ({
      query: {
        pages: [{
          title: 'Hardik Pandya',
          canonicalurl: 'https://example.com/hardik',
          thumbnail: { source: 'https://example.com/hardik.jpg' },
          terms: { description: ['Indian cricketer'] },
        }],
      },
    }),
  }))
  assert.equal(untrusted, null)
})

test('public person photos support initials and a wider range of professions', async () => {
  const image = await lookupPublicPersonImage('Show me A P J Abdul Kalam image', async () => ({
    ok: true,
    json: async () => ({
      query: {
        pages: [{
          index: 1,
          title: 'APJ Abdul Kalam',
          canonicalurl: 'https://en.wikipedia.org/wiki/A._P._J._Abdul_Kalam',
          thumbnail: { source: 'https://upload.wikimedia.org/wikipedia/commons/kalam.jpg' },
          terms: { description: ['Indian aerospace engineer and educator'] },
        }],
      },
    }),
  }))
  assert.deepEqual(image, {
    title: 'APJ Abdul Kalam',
    description: 'Indian aerospace engineer and educator',
    imageUrl: 'https://upload.wikimedia.org/wikipedia/commons/kalam.jpg',
    pageUrl: 'https://en.wikipedia.org/wiki/A._P._J._Abdul_Kalam',
  })

  const wrestler = await lookupPublicPersonImage('Dwayne Johnson portrait', async () => ({
    ok: true,
    json: async () => ({
      query: {
        pages: [{
          index: 1,
          title: 'Dwayne Johnson',
          canonicalurl: 'https://en.wikipedia.org/wiki/Dwayne_Johnson',
          thumbnail: { source: 'https://upload.wikimedia.org/wikipedia/commons/dwayne.jpg' },
          terms: { description: ['American actor and professional wrestler'] },
        }],
      },
    }),
  }))
  assert.equal(wrestler?.title, 'Dwayne Johnson')
})

test('explicit photo requests return a direct image without depending on the AI provider', async () => {
  let requestedSearch = ''
  const reply = await directPublicPersonImageReply('Can you show me Lionel Messi image?', async (endpoint) => {
    requestedSearch = new URL(endpoint).searchParams.get('gsrsearch')
    return {
      ok: true,
      json: async () => ({
        query: {
          pages: [{
            index: 1,
            title: 'Lionel Messi',
            canonicalurl: 'https://en.wikipedia.org/wiki/Lionel_Messi',
            thumbnail: { source: 'https://upload.wikimedia.org/wikipedia/commons/messi.jpg' },
            terms: { description: ['Argentine footballer'] },
          }],
        },
      }),
    }
  })
  assert.equal(requestedSearch, 'Lionel Messi')
  assert.match(reply, /reliable public photo of Lionel Messi/)
  assert.match(reply, /!\[Lionel Messi\]\(https:\/\/upload\.wikimedia\.org/)
})

test('fallback models are reserved for recoverable provider failures', () => {
  assert.equal(canUseFallbackModel({ status: 503 }), true)
  assert.equal(canUseFallbackModel({ status: 404 }), true)
  assert.equal(canUseFallbackModel({ status: 429 }), true)
  assert.equal(canUseFallbackModel({ status: 401 }), false)
  assert.equal(canUseFallbackModel({ code: 'insufficient_quota' }), false)
})

test('Groq retry delays respect retry-after and distinguish daily allowance exhaustion', () => {
  assert.equal(providerRetryDelayMs({ status: 429, headers: { 'retry-after': '2.5' } }), 2500)
  assert.equal(providerRetryDelayMs({ status: 503 }), 400)
  assert.equal(providerRetryDelayMs({ status: 400 }), 0)
  assert.equal(isDailyQuotaError({ status: 429, message: 'Requests per day (RPD) limit reached' }), true)
  assert.equal(isDailyQuotaError({ status: 429, message: 'Requests per minute limit reached' }), false)
})

test('temporary rate limits fall through to the second configured Groq model', async () => {
  const calls = []
  const result = await requestWithModelFallback(
    {
      provider: 'groq',
      model: 'rate-test-primary',
      fallbackModel: 'rate-test-fallback',
    },
    async (model) => {
      calls.push(model)
      if (model === 'rate-test-primary') throw { status: 429, headers: { 'retry-after': '10' } }
      return { ok: true }
    },
  )
  assert.equal(result.model, 'rate-test-fallback')
  assert.deepEqual(calls, ['rate-test-primary', 'rate-test-fallback'])
})

test('a configured model pool keeps rotating until a model succeeds', async () => {
  const calls = []
  const result = await requestWithModelFallback(
    {
      provider: 'groq',
      model: 'pool-primary',
      models: ['pool-primary', 'pool-secondary', 'pool-tertiary'],
    },
    async (model) => {
      calls.push(model)
      if (model === 'pool-primary') throw { status: 429, headers: { 'retry-after': '10' } }
      if (model === 'pool-secondary') throw { status: 503 }
      return { ok: true }
    },
  )
  assert.equal(result.model, 'pool-tertiary')
  assert.deepEqual(calls, ['pool-primary', 'pool-secondary', 'pool-tertiary'])
})

test('JSON-only Groq fallback models are validated before their proposals are accepted', async () => {
  let request
  const client = {
    chat: {
      completions: {
        create: async (input) => {
          request = input
          return {
            choices: [{
              message: {
                content: JSON.stringify({
                  reply: 'A concise validated answer.',
                  action: 'NONE',
                  title: null,
                  content: null,
                  description: null,
                  category: null,
                  priority: null,
                  scheduledAt: null,
                  repeat: null,
                  frequency: null,
                  selectedDays: null,
                  reminders: null,
                  application: null,
                  mailProvider: null,
                  recipient: null,
                  subject: null,
                  body: null,
                  query: null,
                  phone: null,
                  message: null,
                }),
              },
            }],
          }
        },
      },
    },
  }
  const proposal = await requestStructuredProposal(
    client,
    { provider: 'groq' },
    'qwen/qwen3.6-27b',
    'Answer safely.',
    [{ role: 'user', content: 'Hello' }],
    { maxOutputTokens: 500, reasoning: { effort: 'low' } },
  )
  assert.equal(proposal.action, 'NONE')
  assert.equal(proposal.reply, 'A concise validated answer.')
  assert.deepEqual(request.response_format, { type: 'json_object' })
  assert.equal(request.reasoning_effort, 'none')
})

test('Gemini compatibility requests use a validated structured chat response', async () => {
  let request
  const client = {
    chat: {
      completions: {
        create: async (input) => {
          request = input
          return {
            choices: [{
              message: {
                content: JSON.stringify({
                  reply: 'A concise Gemini answer.',
                  action: 'NONE',
                  title: null,
                  content: null,
                  description: null,
                  category: null,
                  priority: null,
                  scheduledAt: null,
                  repeat: null,
                  frequency: null,
                  selectedDays: null,
                  reminders: null,
                  application: null,
                  mailProvider: null,
                  recipient: null,
                  subject: null,
                  body: null,
                  query: null,
                  phone: null,
                  message: null,
                }),
              },
            }],
          }
        },
      },
    },
  }
  const proposal = await requestStructuredProposal(
    client,
    { provider: 'gemini' },
    'gemini-3.6-flash',
    'Answer safely.',
    [{ role: 'user', content: 'Hello' }],
    { maxOutputTokens: 500 },
  )
  assert.equal(proposal.reply, 'A concise Gemini answer.')
  assert.equal(request.model, 'gemini-3.6-flash')
  assert.equal(request.reasoning_effort, 'low')
  assert.equal(request.response_format.type, 'json_schema')
  assert.equal(request.temperature, 0.2)
})

test('short provider cooldowns get one bounded automatic retry', async () => {
  const calls = []
  const waits = []
  const config = {
    provider: 'groq',
    model: 'cooldown-test-primary',
    fallbackModel: 'cooldown-test-fallback',
  }
  const result = await requestWithModelFallback(
    config,
    async (model) => {
      calls.push(model)
      if (calls.length <= 2) throw { status: 503 }
      return { ok: true }
    },
    async (delay) => {
      waits.push(delay)
      await new Promise((resolve) => setTimeout(resolve, delay))
    },
  )
  assert.equal(result.model, 'cooldown-test-primary')
  assert.deepEqual(calls, [
    'cooldown-test-primary',
    'cooldown-test-fallback',
    'cooldown-test-primary',
  ])
  assert.deepEqual(waits, [400])
})

test('recent identical live searches reuse the answer instead of spending another request', async () => {
  const message = `Latest neutral politics cache test ${Date.now()}`
  const history = [{ role: 'user', content: message }]
  const config = {
    provider: 'groq',
    label: 'Groq',
    model: 'cache-test-primary',
    fallbackModel: 'cache-test-fallback',
  }
  let calls = 0
  const client = {
    responses: {
      create: async () => {
        calls += 1
        return { output_text: 'A cached live answer.' }
      },
    },
  }
  const first = await answerWithLiveSearch(
    client,
    config,
    message,
    'Asia/Calcutta',
    history,
    { maxOutputTokens: 200, reasoning: { effort: 'low' } },
  )
  const second = await answerWithLiveSearch(
    client,
    config,
    message,
    'Asia/Calcutta',
    history,
    { maxOutputTokens: 200, reasoning: { effort: 'low' } },
  )
  assert.equal(first.proposal.reply, 'A cached live answer.')
  assert.equal(second.proposal.reply, 'A cached live answer.')
  assert.equal(calls, 1)
  assert.equal(
    liveSearchCacheKey(message, 'Asia/Calcutta', history),
    liveSearchCacheKey(message, 'Asia/Calcutta', history),
  )
  assert.notEqual(
    liveSearchCacheKey(message, 'Asia/Calcutta', history),
    liveSearchCacheKey(message, 'Asia/Calcutta', [{ role: 'user', content: `${message} changed` }]),
  )
})
