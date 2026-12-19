import test from 'node:test'
import assert from 'node:assert/strict'
import {
  assistantModelOptions,
  modelName,
  resolveAssistantModelSelection,
  statusLabel,
  statusTitle,
} from '../src/utils/assistantStatus.js'

test('assistant model names are human readable', () => {
  assert.equal(modelName('gpt-5.6-sol'), 'GPT-5.6 Sol')
  assert.equal(modelName('gpt-5.6-terra'), 'GPT-5.6 Terra')
  assert.equal(modelName('openai/gpt-oss-120b'), 'GPT-OSS 120B')
  assert.equal(modelName('qwen/qwen3.6-27b'), 'Qwen 3.6 27B')
  assert.equal(modelName('gemini-3.6-flash'), 'Gemini 3.6 Flash')
})

test('assistant model options keep unconfigured providers visible but unavailable', () => {
  const options = assistantModelOptions({
    provider: 'groq',
    defaultProvider: 'groq',
    providers: [
      {
        id: 'groq',
        label: 'Groq',
        configured: true,
        models: ['openai/gpt-oss-20b', 'openai/gpt-oss-120b'],
      },
      {
        id: 'openai',
        label: 'OpenAI',
        configured: false,
        models: ['gpt-5.6-sol'],
      },
      {
        id: 'gemini',
        label: 'Gemini',
        configured: false,
        models: ['gemini-3.6-flash'],
      },
    ],
  })
  assert.equal(options[0].label, 'Auto · Groq')
  assert.equal(options.find((option) => option.value === 'groq:openai/gpt-oss-120b').disabled, false)
  assert.equal(options.find((option) => option.value === 'openai:gpt-5.6-sol').disabled, true)
  assert.equal(options.find((option) => option.value === 'gemini:gemini-3.6-flash').disabled, true)
  assert.deepEqual(
    resolveAssistantModelSelection(options, 'groq:openai/gpt-oss-120b'),
    { provider: 'groq', model: 'openai/gpt-oss-120b' },
  )
  assert.deepEqual(
    resolveAssistantModelSelection(options, 'openai:gpt-5.6-sol'),
    { provider: 'auto', model: null },
  )
})

test('automatic selection shows when multiple provider backups are configured', () => {
  const options = assistantModelOptions({
    defaultProvider: 'groq',
    providers: [
      { id: 'groq', label: 'Groq', configured: true, models: ['openai/gpt-oss-20b'] },
      { id: 'gemini', label: 'Gemini', configured: true, models: ['gemini-3.6-flash'] },
      { id: 'openai', label: 'OpenAI', configured: true, models: ['gpt-5.6-sol'] },
    ],
  })
  assert.equal(options[0].label, 'Auto · Groq + 2 backups')
})

test('assistant status distinguishes ready AI from local fallback', () => {
  assert.deepEqual(statusLabel({ provider: 'openai', mode: 'ai', model: 'gpt-5.6-sol' }, 'online'), { tone: 'ready', text: 'GPT-5.6 Sol · OpenAI' })
  assert.deepEqual(statusLabel({ provider: 'groq', mode: 'ai', model: 'openai/gpt-oss-120b' }, 'online'), { tone: 'ready', text: 'GPT-OSS 120B · Groq' })
  assert.deepEqual(
    statusLabel({ provider: 'groq', mode: 'ai', model: 'qwen/qwen3.6-27b', modelPoolSize: 3 }, 'online'),
    { tone: 'ready', text: 'Qwen 3.6 27B · Groq · Auto 3' },
  )
  assert.deepEqual(statusLabel({ mode: 'local', state: 'unavailable' }, 'online'), { tone: 'warning', text: 'Local mode' })
  assert.deepEqual(statusLabel({ issue: 'rate_limit', mode: 'local', state: 'limited' }, 'online'), { tone: 'warning', text: 'Rate limited' })
  assert.deepEqual(
    statusLabel({ issue: 'all_providers_unavailable', mode: 'local', state: 'unavailable' }, 'online'),
    { tone: 'warning', text: 'All AI providers unavailable' },
  )
  assert.deepEqual(statusLabel(null, 'offline'), { tone: 'offline', text: 'Offline' })
})

test('quota status uses a specific actionable heading', () => {
  assert.equal(statusTitle('quota'), 'AI answers need API credits')
  assert.equal(statusTitle('rate_limit'), 'AI limit remains after automatic retries')
})

test('attachment failures clearly ask for an image retry', () => {
  const status = { issue: 'attachment_processing', mode: 'limited', state: 'limited' }
  assert.deepEqual(statusLabel(status, 'online'), { tone: 'warning', text: 'Image needs retry' })
  assert.equal(statusTitle(status.issue), 'MAX could not read this attachment')
})
