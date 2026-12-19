import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { assistantModelGroups, modelName, providerName } from '../src/utils/assistantStatus.js'
import { normalizeSettings } from '../src/utils/validation.js'

test('assistantModelGroups organizes only configured providers with capability hints', () => {
  const groups = assistantModelGroups({
    defaultProvider: 'groq',
    providers: [
      {
        id: 'groq',
        label: 'Groq',
        configured: true,
        discoverySource: 'live_api',
        models: ['openai/gpt-oss-20b', 'qwen/qwen3.8-27b'],
        modelDetails: [
          { id: 'openai/gpt-oss-20b', capabilities: { vision: false, reasoning: true, webSearch: true } },
          { id: 'qwen/qwen3.8-27b', capabilities: { vision: true, reasoning: true, webSearch: false } },
        ],
      },
      {
        id: 'anthropic',
        label: 'Anthropic Claude',
        configured: true,
        discoverySource: 'live_api',
        models: ['claude-sonnet-4-20250514'],
        modelDetails: [
          { id: 'claude-sonnet-4-20250514', capabilities: { vision: true, reasoning: true, webSearch: false } },
        ],
      },
      {
        id: 'mistral',
        label: 'Mistral',
        configured: false,
        models: [],
      },
    ],
  })

  assert.equal(groups[0].id, 'auto')
  assert.equal(groups.some((g) => g.id === 'groq'), true)
  assert.equal(groups.some((g) => g.id === 'anthropic'), true)
  assert.equal(groups.some((g) => g.id === 'mistral'), false)

  const qwenOption = groups.find((g) => g.id === 'groq').options.find((o) => o.model === 'qwen/qwen3.8-27b')
  assert.match(qwenOption.label, /Qwen 3\.8 27B/)
  assert.match(qwenOption.label, /Vision/)
  assert.equal(providerName('anthropic'), 'Anthropic Claude')
  assert.equal(modelName('deepseek-chat'), 'DeepSeek Chat')
})

test('normalizeSettings preserves all supported AI providers cleanly', () => {
  for (const provider of ['auto', 'openai', 'groq', 'gemini', 'anthropic', 'deepseek', 'mistral', 'openrouter', 'custom']) {
    assert.equal(normalizeSettings({ defaultProvider: provider }).defaultProvider, provider)
  }
  assert.equal(normalizeSettings({ defaultProvider: 'unknown-provider' }).defaultProvider, 'auto')
})

test('Assistant composer renders optgroup model selector, refresh control, and fallback notice', async () => {
  const [assistantSource, settingsSource] = await Promise.all([
    readFile(new URL('../src/pages/AssistantPageCloud.jsx', import.meta.url), 'utf8'),
    readFile(new URL('../src/pages/SettingsPage.jsx', import.meta.url), 'utf8'),
  ])
  assert.match(assistantSource, /<optgroup/)
  assert.match(assistantSource, /refreshModelsCatalog/)
  assert.match(assistantSource, /fallback active/)
  assert.match(settingsSource, /refreshProvidersCatalog/)
  assert.match(settingsSource, /anthropic/)
})
