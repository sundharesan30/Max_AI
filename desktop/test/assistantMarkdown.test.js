import test from 'node:test'
import assert from 'node:assert/strict'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import Markdown from 'react-markdown'
import remarkGfm from 'remark-gfm'
import { isBlockCode, normalizedCodeLanguage, remarkSafeLineBreaks } from '../src/utils/assistantMarkdown.js'

test('assistant Markdown recognizes fenced code languages and safe aliases', () => {
  assert.equal(normalizedCodeLanguage('language-js'), 'javascript')
  assert.equal(normalizedCodeLanguage('language-html'), 'markup')
  assert.equal(normalizedCodeLanguage('language-python'), 'python')
  assert.equal(normalizedCodeLanguage('language-unknown-runtime'), 'text')
})

test('assistant Markdown keeps inline code separate from fenced code blocks', () => {
  assert.equal(isBlockCode('', 'isAuthorized'), false)
  assert.equal(isBlockCode('language-js', 'const ready = true'), true)
  assert.equal(isBlockCode('', 'line one\nline two'), true)
})

test('assistant Markdown converts provider br tags into safe table line breaks', () => {
  const content = '| City | Details |\n| --- | --- |\n| Chennai | First office.<br>Second office. |'
  const markup = renderToStaticMarkup(createElement(
    Markdown,
    { remarkPlugins: [remarkGfm, remarkSafeLineBreaks] },
    content,
  ))

  assert.match(markup, /<td>First office\.<br\/>\s*Second office\.<\/td>/)
  assert.doesNotMatch(markup, /&lt;br/)
})

test('assistant Markdown leaves unrelated raw HTML escaped', () => {
  const content = 'Safe text <script>unsafe()</script>'
  const markup = renderToStaticMarkup(createElement(
    Markdown,
    { remarkPlugins: [remarkGfm, remarkSafeLineBreaks] },
    content,
  ))

  assert.match(markup, /&lt;script&gt;unsafe\(\)&lt;\/script&gt;/)
})
