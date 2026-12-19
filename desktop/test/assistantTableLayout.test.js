import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'

const contentSource = await readFile(new URL('../src/components/assistant/AssistantMessageContent.jsx', import.meta.url), 'utf8')
const styleSource = await readFile(new URL('../src/styles/components.css', import.meta.url), 'utf8')

test('assistant tables use a keyboard-scrollable wrapper', () => {
  assert.match(contentSource, /className="assistant-table-scroll"/)
  assert.match(contentSource, /aria-label="Scrollable response table"/)
  assert.match(contentSource, /tabIndex=\{0\}/)
})

test('assistant table cells preserve whole words and useful column widths', () => {
  assert.match(styleSource, /\.assistant-table-scroll\s*\{[^}]*overflow-x:\s*auto/s)
  assert.match(styleSource, /\.assistant-markdown table\s*\{[^}]*min-width:\s*520px/s)
  assert.match(styleSource, /\.assistant-markdown th,\s*\.assistant-markdown td\s*\{[^}]*overflow-wrap:\s*break-word/s)
  assert.match(styleSource, /\.assistant-markdown th,\s*\.assistant-markdown td\s*\{[^}]*word-break:\s*normal/s)
  assert.match(styleSource, /\.assistant-markdown th:first-child,\s*\.assistant-markdown td:first-child\s*\{[^}]*min-width:\s*8\.5rem/s)
})
