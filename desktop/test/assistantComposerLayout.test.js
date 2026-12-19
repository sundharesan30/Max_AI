import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'

const assistantSource = await readFile(new URL('../src/pages/AssistantPageCloud.jsx', import.meta.url), 'utf8')
const mymateCssSource = await readFile(new URL('../src/styles/mymate2.css', import.meta.url), 'utf8')

test('assistant composer reserves separate controls for attachment, mic, model and send', () => {
  assert.match(assistantSource, /mymate-composer-box/)
  assert.match(assistantSource, /aria-label="Attach file"/)
  assert.match(assistantSource, /aria-label="AI provider and model"/)
  assert.match(assistantSource, /Start voice recording/)
  assert.match(assistantSource, /type="submit"/)
  assert.match(assistantSource, /mymate-send-btn/)
})

test('assistant textarea remains always editable without blocking during AI response', () => {
  assert.doesNotMatch(assistantSource, /id="assistant-input"[\s\S]{0,500}\bdisabled=/)
})

test('assistant composer toolbar and send styles are defined in mymate2.css', () => {
  assert.match(assistantSource, /attachmentLoading \? 'Adding…' : 'Attach'/)
  assert.match(mymateCssSource, /\.mymate-composer-toolbar/)
  assert.match(mymateCssSource, /\.mymate-send-btn/)
})
