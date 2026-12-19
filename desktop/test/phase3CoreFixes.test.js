import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { serializeAssistantAttachment } from '../src/utils/assistantAttachments.js'
import { parseAssistantCommand } from '../src/utils/assistantParser.js'

test('serializeAssistantAttachment strips strict-rejected extra fields and preserves schema shape', () => {
  const cleanText = serializeAssistantAttachment({
    kind: 'text',
    name: 'notes.md',
    mimeType: 'text/markdown',
    size: 42,
    text: 'Hello world',
    blocks: [{ type: 'section', text: 'extra field' }],
  })
  assert.deepEqual(cleanText, {
    kind: 'text',
    name: 'notes.md',
    mimeType: 'text/markdown',
    size: 42,
    text: 'Hello world',
  })
})

test('parseAssistantCommand never fabricates @example.com emails for missing recipients', () => {
  const parsed = parseAssistantCommand('send email to John about budget review')
  assert.equal(parsed.action, 'compose_email')
  assert.equal(parsed.requiresConfirmation, false)
  assert.ok(parsed.errors.includes('Recipient email address is required'))
  assert.doesNotMatch(JSON.stringify(parsed), /example\.com/)
})

test('Phase 3 desktop fixes wire real uploads, plan saves, stop button, and remove fake code runner', async () => {
  const [contentSource, assistantSource, filesSource, projectsSource] = await Promise.all([
    readFile(new URL('../src/components/assistant/AssistantMessageContent.jsx', import.meta.url), 'utf8'),
    readFile(new URL('../src/pages/AssistantPageCloud.jsx', import.meta.url), 'utf8'),
    readFile(new URL('../src/pages/FilesPage.jsx', import.meta.url), 'utf8'),
    readFile(new URL('../src/pages/ProjectsPage.jsx', import.meta.url), 'utf8'),
  ])

  assert.doesNotMatch(contentSource, /runCodeSandbox|new Function|Program compiled and ran cleanly/)
  assert.match(assistantSource, /stopGeneration/)
  assert.match(assistantSource, /AbortController/)
  assert.match(assistantSource, /mymate-send-btn stop/)
  assert.doesNotMatch(assistantSource, /actions\.savePlan/)
  assert.match(assistantSource, /actions\.updateTask/)
  assert.doesNotMatch(filesSource, /byteSize:\s*prepared\.size/)
  assert.doesNotMatch(projectsSource, /byteSize:\s*prepared\.size/)
})
