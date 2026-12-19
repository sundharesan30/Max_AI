import test from 'node:test'
import assert from 'node:assert/strict'
import {
  documentOcrProviderSequence,
  ocrRetryDelayMs,
  parseOcrBatchResponse,
  withOcrRetry,
} from '../src/services/documentOcrService.js'

test('document OCR follows the selected vision provider without exposing unconfigured services', () => {
  const env = {
    ASSISTANT_PROVIDER: 'groq',
    GROQ_API_KEY: 'groq-key',
    GROQ_VISION_MODEL: 'groq-vision',
    GEMINI_API_KEY: 'gemini-key',
    GEMINI_MODEL: 'gemini-flash',
    OPENAI_API_KEY: '',
    OPENAI_MODEL: 'openai-vision',
  }
  assert.deepEqual(documentOcrProviderSequence(env, 'gemini', 'gemini-selected'), [{
    provider: 'gemini',
    apiKey: 'gemini-key',
    baseURL: 'https://generativelanguage.googleapis.com/v1beta/openai/',
    model: 'gemini-selected',
  }])
  assert.deepEqual(
    documentOcrProviderSequence(env, 'auto').map((config) => config.provider),
    ['gemini', 'groq'],
  )
})

test('document OCR restores batched pages in the requested order', () => {
  const requestedPages = [{ pageNumber: 8 }, { pageNumber: 9 }]
  const result = parseOcrBatchResponse(`\n\`\`\`json
    {"pages":[
      {"pageNumber":9,"text":"Page nine"},
      {"pageNumber":8,"text":"Page eight"}
    ]}
  \`\`\``, requestedPages)

  assert.deepEqual(result, [
    { pageNumber: 8, text: 'Page eight' },
    { pageNumber: 9, text: 'Page nine' },
  ])
})

test('document OCR respects provider retry timing and recovers from a transient 429', async () => {
  assert.equal(ocrRetryDelayMs({ status: 429, headers: { 'retry-after': '2.5' } }), 2_500)
  assert.equal(ocrRetryDelayMs({ status: 429, message: '429 status code (no body)' }, 0), 3_500)
  assert.equal(ocrRetryDelayMs({ status: 400 }), 0)

  const waits = []
  let calls = 0
  const result = await withOcrRetry(async () => {
    calls += 1
    if (calls === 1) throw Object.assign(new Error('429 status code (no body)'), { status: 429 })
    return 'page text'
  }, async (delay) => waits.push(delay))

  assert.equal(result, 'page text')
  assert.equal(calls, 2)
  assert.deepEqual(waits, [3_500])
})
