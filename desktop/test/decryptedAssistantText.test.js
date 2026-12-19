import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'

const messageContent = await readFile(new URL('../src/components/assistant/AssistantMessageContent.jsx', import.meta.url), 'utf8')
const decryptedText = await readFile(new URL('../src/components/effects/DecryptedText.jsx', import.meta.url), 'utf8')

test('Assistant paragraphs render clean readable text without cipher-scrambling animation', () => {
  assert.match(messageContent, /function ReadableParagraph/)
  assert.doesNotMatch(messageContent, /DecryptedText/)
  assert.match(messageContent, /p: \(\{ children \}\) => <ReadableParagraph>/)
})

test('DecryptedText preserves accessible original text and reduced-motion behavior', () => {
  assert.match(decryptedText, /<span style=\{srOnly\}>\{text\}<\/span>/)
  assert.match(decryptedText, /prefers-reduced-motion: reduce/)
  assert.match(decryptedText, /observer\.disconnect\(\)/)
})
