import test from 'node:test'
import assert from 'node:assert/strict'
import { registerSchema } from '../src/validators/authSchemas.js'
import { assistantMessageSchema, voiceSpeechSchema, voiceTranscriptionSchema } from '../src/validators/assistantSchemas.js'
import { createHabitSchema } from '../src/validators/habitSchemas.js'
import { createReminderSchema } from '../src/validators/reminderSchemas.js'
import { createTaskSchema } from '../src/validators/taskSchemas.js'

test('registration requires a strong bounded password', () => {
  assert.equal(registerSchema.safeParse({ name: 'Sundhar', email: 'USER@example.com', password: 'weak', timeZone: 'Asia/Kolkata' }).success, false)
  const result = registerSchema.parse({ name: ' Sundhar ', email: 'USER@example.com', password: 'StrongPass1', timeZone: 'Asia/Kolkata' })
  assert.equal(result.email, 'user@example.com')
  assert.equal(result.name, 'Sundhar')
})

test('selected-day habits require unique weekdays', () => {
  assert.equal(createHabitSchema.safeParse({ name: 'Study', frequency: 'SELECTED_DAYS', selectedDays: [] }).success, false)
  assert.equal(createHabitSchema.safeParse({ name: 'Study', frequency: 'SELECTED_DAYS', selectedDays: [1, 1] }).success, false)
  assert.equal(createHabitSchema.safeParse({ name: 'Study', frequency: 'SELECTED_DAYS', selectedDays: [1, 3, 5] }).success, true)
})

test('task and reminder schemas reject malformed timestamps and unknown fields', () => {
  assert.equal(createTaskSchema.safeParse({ title: 'Test', priority: 'URGENT' }).success, false)
  assert.equal(createTaskSchema.safeParse({ title: 'Test', injected: true }).success, false)
  assert.equal(createReminderSchema.safeParse({ title: 'Study', scheduledAt: 'tomorrow', repeat: 'NONE' }).success, false)
  assert.equal(createReminderSchema.safeParse({ title: 'Study', scheduledAt: '2026-07-20T19:00:00+05:30', repeat: 'NONE' }).success, true)
})

test('assistant attachments are bounded and require supported structured content', () => {
  const textAttachment = {
    kind: 'text',
    name: 'notes.md',
    mimeType: 'text/markdown',
    size: 18,
    text: '# Study notes',
  }
  const parsed = assistantMessageSchema.parse({ message: '', attachments: [textAttachment] })
  assert.match(parsed.message, /analyze the selected files/i)
  assert.equal(parsed.attachments[0].name, 'notes.md')
  assert.equal(parsed.provider, 'auto')
  assert.equal(parsed.model, null)
  assert.equal(assistantMessageSchema.safeParse({
    message: 'Summarize this large PDF extract',
    attachments: [{
      ...textAttachment,
      name: 'large-report.pdf',
      mimeType: 'application/pdf',
      size: 2_000_000,
      text: 'x'.repeat(2_000_000),
    }],
  }).success, true)
  assert.equal(assistantMessageSchema.safeParse({
    message: 'Reject an oversized extracted payload',
    attachments: [{
      ...textAttachment,
      name: 'too-large-report.pdf',
      mimeType: 'application/pdf',
      size: 2_000_001,
      text: 'x'.repeat(2_000_001),
    }],
  }).success, false)
  assert.deepEqual(assistantMessageSchema.parse({ message: 'Check section four', documentIds: ['doc-1'] }).documentIds, ['doc-1'])
  assert.equal(assistantMessageSchema.safeParse({
    message: 'Too many files',
    documentIds: Array.from({ length: 11 }, (_, index) => `doc-${index}`),
  }).success, false)
  assert.equal(assistantMessageSchema.safeParse({
    message: 'Use Gemini',
    provider: 'gemini',
    model: 'gemini-3.6-flash',
  }).success, true)
  assert.equal(assistantMessageSchema.safeParse({
    message: 'Use an untrusted model',
    provider: 'custom-provider',
    model: '../../secret',
  }).success, false)
  assert.equal(assistantMessageSchema.safeParse({
    message: 'Inspect this',
    attachments: [{
      kind: 'image',
      name: 'unsafe.svg',
      mimeType: 'image/svg+xml',
      size: 20,
      dataUrl: 'data:image/svg+xml;base64,PHN2Zz4=',
    }],
  }).success, false)
  assert.equal(assistantMessageSchema.safeParse({ message: '', attachments: [] }).success, false)
  assert.equal(assistantMessageSchema.safeParse({ message: 'x'.repeat(8000), attachments: [] }).success, true)
  assert.equal(assistantMessageSchema.safeParse({ message: 'x'.repeat(8001), attachments: [] }).success, false)
})

test('voice schemas accept bounded audio and restrict speech voices', () => {
  const audio = {
    kind: 'audio',
    name: 'voice.webm',
    mimeType: 'audio/webm',
    size: 3,
    dataUrl: 'data:audio/webm;base64,YWJj',
  }
  assert.equal(voiceTranscriptionSchema.safeParse({ audio }).success, true)
  assert.equal(voiceTranscriptionSchema.safeParse({
    audio: { ...audio, kind: 'video', mimeType: 'video/webm' },
  }).success, false)
  assert.equal(voiceSpeechSchema.safeParse({ text: 'Hello', voice: 'hannah' }).success, true)
  assert.equal(voiceSpeechSchema.safeParse({ text: 'Hello', voice: 'unknown' }).success, false)
  assert.equal(voiceSpeechSchema.safeParse({ text: 'x'.repeat(601) }).success, false)
})
