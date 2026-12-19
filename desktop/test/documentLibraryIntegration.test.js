import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'

const pageSource = await readFile(new URL('../src/pages/AssistantPageCloud.jsx', import.meta.url), 'utf8')
const filesPageSource = await readFile(new URL('../src/pages/FilesPage.jsx', import.meta.url), 'utf8')
const apiSource = await readFile(new URL('../src/services/assistantApi.js', import.meta.url), 'utf8')
const attachmentSource = await readFile(new URL('../src/utils/assistantAttachments.js', import.meta.url), 'utf8')
const pdfExtractorSource = await readFile(new URL('../src/utils/pdfDocumentExtractor.js', import.meta.url), 'utf8')

test('Assistant and Files expose an authenticated reusable document library and selected-file queries', () => {
  assert.match(apiSource, /documents:\s*\(projectId = null\) => apiClient\.get\('\/assistant\/documents'/)
  assert.match(apiSource, /addDocument: \(document, selection = \{\}\) => apiClient\.post\('\/assistant\/documents'/)
  assert.match(apiSource, /analyzeDocuments:\s*\(documentIds/)
  assert.match(apiSource, /removeDocument: \(id\) => apiClient\.delete/)
  assert.match(apiSource, /documentIds/)
  assert.match(pageSource, /assistantApi\.addDocument/)
  assert.match(pageSource, /selectedDocumentIds/)
  assert.match(pageSource, /message-document-sources/)
  assert.match(filesPageSource, /assistantApi\.analyzeDocuments/)
  assert.match(filesPageSource, /Compare Selected/)
  assert.match(filesPageSource, /Generate Report/)
})

test('large text, spreadsheet, and PDF extracts are bounded for server-side chunking instead of one-shot truncation', () => {
  assert.match(pdfExtractorSource, /MAX_TEXT_CHARACTERS = 2_000_000/)
  assert.match(attachmentSource, /const extractedSize = new TextEncoder\(\)\.encode\(text\)\.byteLength/)
  assert.match(pdfExtractorSource, /Page \$\{pageNumber\}/)
  assert.match(pdfExtractorSource, /renderPdfPageForOcr/)
  assert.match(attachmentSource, /pageImages/)
  assert.match(attachmentSource, /\.xlsx/)
})

test('Assistant shows pending progress as soon as attachment work starts', () => {
  assert.match(pageSource, /setPendingAttachments\(\(current\) => \[\.\.\.current, \.\.\.pending\]\)/)
  assert.match(pageSource, /Reading \$\{attachment\.pageImages\.length\} scanned page/)
  assert.match(pageSource, /pendingAttachments\.map/)
})
