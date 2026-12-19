import test from 'node:test'
import assert from 'node:assert/strict'
import { configureTestEnvironment } from '../test-support/setup.js'

configureTestEnvironment()

const {
  getFastChatContext,
  isFastConversationTurn,
} = await import('../src/services/assistantService.js')
const {
  analyzeTaskComplexity,
  detectInteractionMode,
} = await import('../src/services/conversationalIntelligence.js')
const { classifyIntent } = await import('../src/services/orchestratorService.js')
const { orderModelsForTask } = await import('../src/services/aiProviderRegistry.js')

test('fast conversation path triggers for normal chat/coding/Tanglish and skips heavy pipelines cleanly', () => {
  for (const fastPrompt of [
    'Hi Max.',
    'What is Java?',
    'Explain async and await with a simple example',
    'Enna panra machan?',
    'Tell me a quick joke',
  ]) {
    const cls = classifyIntent(fastPrompt)
    assert.equal(cls.primaryIntent, 'conversation')
    assert.equal(
      isFastConversationTurn({ message: fastPrompt, mode: 'standard' }, cls, [], []),
      true,
      `Expected fast path for "${fastPrompt}"`,
    )
  }

  for (const nonFastPrompt of [
    'Open JioHotstar',
    "Search today's cricket news",
    'Show my pending tasks',
    'Continue my ResQRoute project',
    'Create a resume PDF for me',
  ]) {
    const cls = classifyIntent(nonFastPrompt)
    assert.equal(
      isFastConversationTurn({ message: nonFastPrompt, mode: 'standard' }, cls, [], []),
      false,
      `Expected non-fast path for "${nonFastPrompt}"`,
    )
  }

  // Grounded documents bypass fast-path so RAG retrieval always executes
  assert.equal(
    isFastConversationTurn({ message: 'Summarize this file', mode: 'standard' }, { primaryIntent: 'conversation' }, ['doc-1'], []),
    false,
  )
})

test('getFastChatContext avoids scanning tasks, habits, reminders, activities, or connectors', async () => {
  let calledTask = false
  let calledHabit = false
  let calledReminder = false
  const stubPrisma = {
    user: { findUnique: async () => ({ name: 'Sundhar' }) },
    userPreference: { findUnique: async () => ({ allowAppWebsiteLaunch: true, memoryEnabled: true, trustedFolders: [], allowedApps: [] }) },
    task: { count: async () => { calledTask = true; return 0 }, findMany: async () => { calledTask = true; return [] } },
    habit: { findMany: async () => { calledHabit = true; return [] } },
    reminder: { findMany: async () => { calledReminder = true; return [] } },
  }

  const ctx = await getFastChatContext(stubPrisma, 'user-fast-1', 'Asia/Kolkata', null)
  assert.equal(ctx.userName, 'Sundhar')
  assert.equal(calledTask, false)
  assert.equal(calledHabit, false)
  assert.equal(calledReminder, false)
})

test('local intent classification meets sub-100ms performance target and smart routing separates fast vs flagship tasks', () => {
  const t0 = performance.now()
  const samples = [
    'Hi Max.',
    'What is Java?',
    'Open JioHotstar',
    "Search today's cricket news",
    'Debug this TypeError and refactor SQL queries across codebase',
  ]
  for (const s of samples) {
    classifyIntent(s)
  }
  const avgMs = (performance.now() - t0) / samples.length
  assert.ok(avgMs < 100, `Expected <100ms intent classification, measured ${avgMs.toFixed(2)}ms`)

  const simpleMode = detectInteractionMode('What is Java?', { primaryIntent: 'conversation' })
  const simpleComplexity = analyzeTaskComplexity('What is Java?', { primaryIntent: 'conversation' }, simpleMode)
  assert.equal(simpleComplexity.complexity, 'low')

  const hardMode = detectInteractionMode('Analyze this architecture deadlock in PostgreSQL', { primaryIntent: 'project_development' })
  const hardComplexity = analyzeTaskComplexity('Analyze this architecture deadlock in PostgreSQL', { primaryIntent: 'project_development' }, hardMode)
  assert.equal(hardComplexity.complexity, 'high')

  const pool = ['openai/gpt-oss-20b', 'openai/gpt-oss-120b', 'qwen/qwen3.8-27b']
  assert.equal(orderModelsForTask(pool, 'groq', { complexity: 'low' })[0], 'openai/gpt-oss-20b')
  assert.equal(orderModelsForTask(pool, 'groq', { complexity: 'high' })[0], 'openai/gpt-oss-120b')
})
