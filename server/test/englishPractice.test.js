import test from 'node:test'
import assert from 'node:assert/strict'
import { assistantMessageSchema } from '../src/validators/assistantSchemas.js'
import {
  enforceEnglishPracticeProposal,
  englishPracticeInstructions,
  englishPracticeTitle,
} from '../src/services/englishPracticeService.js'

test('English practice requests require bounded topic and level choices', () => {
  const parsed = assistantMessageSchema.parse({
    message: 'I want to introduce myself.',
    mode: 'english_practice',
    practiceTopic: 'everyday',
    practiceLevel: 'beginner',
  })
  assert.equal(parsed.mode, 'english_practice')
  assert.equal(parsed.practiceTopic, 'everyday')
  assert.equal(parsed.practiceLevel, 'beginner')
  assert.equal(assistantMessageSchema.safeParse({
    message: 'Hello',
    mode: 'english_practice',
    practiceTopic: 'unknown',
    practiceLevel: 'beginner',
  }).success, false)
  assert.equal(assistantMessageSchema.safeParse({
    message: 'Hello',
    mode: 'english_practice',
    practiceTopic: 'everyday',
  }).success, false)
})

test('English practice instructions stay conversational and prohibit actions', () => {
  const instructions = englishPracticeInstructions('interview', 'advanced')
  assert.match(instructions, /job interview/i)
  assert.match(instructions, /advanced/i)
  assert.match(instructions, /always be NONE/i)
  assert.match(instructions, /exactly one clear follow-up question/i)
  assert.match(instructions, /natural contractions/i)
  assert.equal(englishPracticeTitle('travel'), 'English practice · travel and social situations')
})

test('English practice cannot produce a data-changing proposal', () => {
  const safe = enforceEnglishPracticeProposal({
    reply: 'Let us keep talking.',
    action: 'CREATE_TASK',
    title: 'Unsafe task',
    content: 'Unsafe',
    reminders: [{ title: 'Unsafe' }],
    application: 'browser',
  })
  assert.equal(safe.action, 'NONE')
  assert.equal(safe.title, null)
  assert.equal(safe.reminders, null)
  assert.equal(safe.application, null)
})
