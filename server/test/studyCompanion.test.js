import test from 'node:test'
import assert from 'node:assert/strict'
import { assistantMessageSchema } from '../src/validators/assistantSchemas.js'
import {
  boundedStudyContext,
  enforceStudyCompanionProposal,
  studyCompanionInstructions,
  studyCompanionTitle,
} from '../src/services/studyCompanionService.js'

test('live study requests accept bounded pasted material', () => {
  const parsed = assistantMessageSchema.parse({
    message: 'Why does this happen?',
    mode: 'study_live',
    studyContext: 'Force equals mass times acceleration.',
  })
  assert.equal(parsed.mode, 'study_live')
  assert.equal(parsed.studyContext, 'Force equals mass times acceleration.')
  assert.equal(assistantMessageSchema.safeParse({
    message: 'Explain',
    mode: 'study_live',
    studyContext: 'x'.repeat(16_001),
  }).success, false)
  assert.equal(boundedStudyContext(`  ${'x'.repeat(17_000)}  `).length, 16_000)
})

test('live study instructions stay grounded, visual, and conversational', () => {
  const instructions = studyCompanionInstructions('Photosynthesis changes light energy into chemical energy.', true)
  assert.match(instructions, /study material/i)
  assert.match(instructions, /current camera frame/i)
  assert.match(instructions, /knowledgeable friend/i)
  assert.match(instructions, /always be NONE/i)
  assert.equal(studyCompanionTitle(), 'Live study companion')
})

test('live study cannot produce a data-changing proposal', () => {
  const safe = enforceStudyCompanionProposal({
    reply: 'Let us work through the idea.',
    action: 'CREATE_TASK',
    title: 'Unsafe task',
    content: 'Unsafe',
    application: 'browser',
  })
  assert.equal(safe.action, 'NONE')
  assert.equal(safe.title, null)
  assert.equal(safe.content, null)
  assert.equal(safe.application, null)
})
