import test from 'node:test'
import assert from 'node:assert/strict'
import {
  attachmentKind,
  assistantClipboardFiles,
  formatAttachmentSize,
  normalizedMimeType,
  pdfPageNeedsOcr,
  validateAssistantFile,
  validateAttachmentSelection,
} from '../src/utils/assistantAttachments.js'

test('assistant attachment types are derived from safe MIME types and extensions', () => {
  assert.equal(attachmentKind({ name: 'notes.md', type: '' }), 'text')
  assert.equal(attachmentKind({ name: 'analysis.py', type: '' }), 'text')
  assert.equal(attachmentKind({ name: 'query.sql', type: '' }), 'text')
  assert.equal(attachmentKind({ name: 'photo.jpg', type: 'image/jpeg' }), 'image')
  assert.equal(attachmentKind({ name: 'photo.jpg', type: '' }), 'image')
  assert.equal(attachmentKind({ name: 'animation.gif', type: 'image/gif' }), 'image')
  assert.equal(attachmentKind({ name: 'scan.bmp', type: '' }), 'image')
  assert.equal(attachmentKind({ name: 'report.pdf', type: 'application/pdf' }), 'text')
  assert.equal(normalizedMimeType({ name: 'report.pdf', type: 'application/pdf' }, 'text'), 'application/pdf')
  assert.equal(attachmentKind({ name: 'lecture.mp4', type: 'video/mp4' }), 'video')
  assert.equal(attachmentKind({ name: 'installer.exe', type: 'application/octet-stream' }), null)
  assert.equal(normalizedMimeType({ name: 'recording.wav', type: 'audio/x-wav' }, 'audio'), 'audio/wav')
})

test('sparse PDF page markers trigger visual extraction while real text does not', () => {
  assert.equal(pdfPageNeedsOcr('1/11'), true)
  assert.equal(pdfPageNeedsOcr(''), true)
  assert.equal(pdfPageNeedsOcr('Creating React Context with createContext and a Provider shared across child components.'), false)
})

test('clipboard screenshots are exposed to the existing attachment validator', () => {
  const screenshot = { name: 'screenshot.png', type: 'image/png', size: 512 }
  const files = assistantClipboardFiles({
    items: [{ kind: 'string' }, { kind: 'file', getAsFile: () => screenshot }],
  })
  assert.deepEqual(files, [screenshot])
  assert.equal(validateAssistantFile(files[0]), null)
})

test('assistant attachment limits reject oversized or unsupported files', () => {
  assert.match(validateAssistantFile({ name: 'installer.exe', type: 'application/octet-stream', size: 100 }), /Unsupported/)
  assert.match(validateAssistantFile({ name: 'large.png', type: 'image/png', size: 9 * 1024 * 1024 }), /8 MB/)
  assert.equal(validateAssistantFile({
    name: 'large-report.pdf',
    type: 'application/pdf',
    size: 75 * 1024 * 1024,
  }), null)
  assert.match(validateAssistantFile({
    name: 'too-large-report.pdf',
    type: 'application/pdf',
    size: 101 * 1024 * 1024,
  }), /100 MB/)
  assert.equal(validateAttachmentSelection([], [
    { name: 'large-report.pdf', type: 'application/pdf', size: 75 * 1024 * 1024 },
  ]), null)
  assert.match(validateAttachmentSelection([], [
    { size: 7 * 1024 * 1024 },
    { size: 19 * 1024 * 1024 },
  ]), /25 MB/)
})

test('attachment sizes are displayed in readable units', () => {
  assert.equal(formatAttachmentSize(900), '900 B')
  assert.equal(formatAttachmentSize(2048), '2 KB')
  assert.equal(formatAttachmentSize(1572864), '1.5 MB')
})
