import test from 'node:test'
import assert from 'node:assert/strict'
import OpenAI from 'openai'
import { configureTestEnvironment } from '../test-support/setup.js'

configureTestEnvironment()

const { getPrisma, setPrismaForTests } = await import('../src/config/database.js')
const {
  analyzeTaskComplexity,
  buildAdaptiveSystemPrompt,
  detectInteractionMode,
  detectLanguageProfile,
  enforceResponseQuality,
  isPureConversationTurn,
} = await import('../src/services/conversationalIntelligence.js')
const {
  buildConversationHistoryWindow,
  deterministicProposal,
  publicPersonQuery,
  requestConversationalReply,
  requiresLiveSearch,
} = await import('../src/services/assistantService.js')
const { classifyIntent, finalizeOrchestration, orchestrateTurnPrecheck } = await import('../src/services/orchestratorService.js')
const { createMemory, searchRelevantMemories } = await import('../src/services/memoryService.js')
const { orderModelsForTask } = await import('../src/services/aiProviderRegistry.js')
const { handleChatDeliverableTurn } = await import('../src/services/artifactGeneratorService.js')
const { createApp } = await import('../src/app.js')
const { createAccessToken } = await import('../src/utils/authTokens.js')

test('language detector accurately handles Tanglish, Tamil script, code-switching, Hindi, and follow-ups', () => {
  for (const tanglishPhrase of [
    'Enna panra?',
    'Saptiya?',
    'Enaku oru doubt',
    'Idha simple ah explain pannu',
    'Na sonnadhu purinjidha?',
    'Indha file open pannu',
    'Na enna panra?',
  ]) {
    const profile = detectLanguageProfile(tanglishPhrase)
    assert.equal(profile.primaryLanguage, 'tanglish', `Expected tanglish for "${tanglishPhrase}", got ${profile.primaryLanguage}`)
    assert.match(profile.responseGuidance, /Tanglish/i)
  }

  assert.equal(detectLanguageProfile('வணக்கம்! இன்று என்ன படிக்கலாம்?').primaryLanguage, 'tamil')
  assert.equal(detectLanguageProfile('आज मौसम कैसा है?').primaryLanguage, 'hindi')
  assert.equal(detectLanguageProfile('kya hal hai bhai, samjhao').primaryLanguage, 'hinglish')
  assert.equal(detectLanguageProfile('ela unnav anna?').primaryLanguage, 'telugu')
  assert.equal(detectLanguageProfile('sukhamano chetta?').primaryLanguage, 'malayalam')
  assert.equal(detectLanguageProfile('hegiddira maga?').primaryLanguage, 'kannada')

  // Short follow-up inherits prior Tanglish conversation context naturally
  const followUp = detectLanguageProfile('why?', [
    { role: 'user', content: 'Quantum computing pathi simple ah sollu' },
    { role: 'assistant', content: 'Super question!' },
  ])
  assert.equal(followUp.primaryLanguage, 'tanglish')

  // Explicit switch back to English works cleanly
  const switched = detectLanguageProfile('Reply in English: explain how async await works in Node.js', [
    { role: 'user', content: 'Enna panra?' },
  ])
  assert.equal(switched.primaryLanguage, 'english')
})

test('casual and Tanglish phrases are never misclassified as Wikipedia public-person lookups', () => {
  for (const casual of [
    'Hi',
    'How are you?',
    'What are you doing?',
    "I'm bored.",
    'Tell me a joke.',
    "Let's talk.",
    'Enna panra?',
    'Na enna panra?',
    'Saptiya?',
    'Saptiya da?',
    'Enaku oru doubt',
    'Idha simple ah explain pannu',
    'Na sonnadhu purinjidha?',
    'Explain quantum computing.',
    'His captaincy?',
  ]) {
    assert.equal(publicPersonQuery(casual), null, `False person lookup on "${casual}"`)
    assert.equal(requiresLiveSearch(casual), false, `Unnecessary live search on "${casual}"`)
  }

  // Real public people & live follow-ups still work properly
  assert.equal(publicPersonQuery('hardic pandiya'), 'hardic pandiya')
  assert.equal(publicPersonQuery('Tell me about MS Dhoni'), 'MS Dhoni')
  assert.equal(requiresLiveSearch('What about CSK?', [{ role: 'user', content: 'Tell me about MS Dhoni and IPL' }]), true)
})

test('personality engine balances casual wit, emotional steadiness, and serious technical precision', () => {
  assert.equal(detectInteractionMode('Hi', { primaryIntent: 'conversation' }), 'casual')
  assert.equal(detectInteractionMode("I'm bored.", { primaryIntent: 'conversation' }), 'casual')
  assert.equal(detectInteractionMode('Enna panra?', { primaryIntent: 'conversation' }), 'casual')
  assert.equal(detectInteractionMode('Tell me a joke.', { primaryIntent: 'conversation' }), 'casual')
  assert.equal(detectInteractionMode('romba tension ah irukku, feeling stressed', { primaryIntent: 'conversation' }), 'emotional_support')
  assert.equal(detectInteractionMode('Debug this PostgreSQL migration TypeError in server', { primaryIntent: 'project_development' }), 'serious_work')
  assert.equal(detectInteractionMode('Explain quantum computing.', { primaryIntent: 'conversation' }), 'knowledge_explainer')

  const casualComplexity = analyzeTaskComplexity('Enna panra?', { primaryIntent: 'conversation' }, 'casual')
  const seriousComplexity = analyzeTaskComplexity('Refactor the PostgreSQL repository and fix the deadlock', { primaryIntent: 'project_development' }, 'serious_work')
  assert.equal(casualComplexity.complexity, 'low')
  assert.ok(casualComplexity.suggestedTemperature >= 0.7)
  assert.equal(seriousComplexity.complexity, 'high')
  assert.ok(seriousComplexity.suggestedTemperature <= 0.35)

  const promptCasual = buildAdaptiveSystemPrompt({
    message: 'Enna panra?',
    interactionMode: 'casual',
    languageProfile: detectLanguageProfile('Enna panra?'),
  })
  assert.match(promptCasual, /CASUAL CONVERSATION/)
  assert.match(promptCasual, /Tanglish/)
  assert.doesNotMatch(promptCasual, /Orchestrator routing:/)

  const promptWork = buildAdaptiveSystemPrompt({
    message: 'Explain this error and fix it',
    interactionMode: 'serious_work',
    structuredActionMode: true,
    context: { userName: 'Sundhar', agentPermissions: { trustedFolders: ['C:\\Projects\\myassisstance'] } },
  })
  assert.match(promptWork, /FOCUSED WORK/)
  assert.match(promptWork, /Skip jokes and emojis/i)
})

test('conversational greetings bypass rigid local templates when online while desktop/Tanglish commands work', () => {
  // When online (default offlineFallback = false), "Hi" goes to the LLM
  const onlineGreeting = deterministicProposal('Hi', {})
  assert.equal(onlineGreeting.localHandled, false)

  // Offline fallback still responds warmly
  const offlineGreeting = deterministicProposal('Hi', {}, { offlineFallback: true })
  assert.equal(offlineGreeting.localHandled, true)
  assert.match(offlineGreeting.reply, /Max/i)

  // Tanglish file / app / project resolution works cleanly
  const ctx = {
    projects: [{ id: 'p1', name: 'ResQRoute', folderPath: 'C:\\Projects\\ResQRoute' }],
    agentPermissions: { trustedFolders: ['C:\\Projects'] },
  }
  const vsOpen = deterministicProposal('VS Code open pannu', ctx)
  assert.equal(vsOpen.action, 'OPEN_APPLICATION')
  assert.equal(vsOpen.application, 'vscode')

  const fileOpen = deterministicProposal('indha file C:\\Projects\\notes.txt open pannu', ctx)
  assert.equal(fileOpen.action, 'OPEN_FILE_PATH')
  assert.equal(fileOpen.path, 'C:\\Projects\\notes.txt')

  const findProj = deterministicProposal('Find my ResQRoute project', ctx)
  assert.equal(findProj.action, 'OPEN_FOLDER')
  assert.equal(findProj.path, 'C:\\Projects\\ResQRoute')

  const searchProj = deterministicProposal('Find my UnknownApp project', { projects: [], agentPermissions: { trustedFolders: ['C:\\Projects'] } })
  assert.equal(searchProj.action, 'SEARCH_FILES')
  assert.equal(searchProj.query, 'UnknownApp')
})

test('orchestration hides internal diagnostics from normal conversation while keeping action traces clean', () => {
  const convPrecheck = orchestrateTurnPrecheck({ message: 'Tell me about MS Dhoni', context: {} })
  assert.equal(convPrecheck.classification.primaryIntent, 'conversation')
  const convReport = finalizeOrchestration({
    precheck: convPrecheck,
    proposal: { action: 'NONE', reply: 'Dhoni is one of India’s most successful captains.' },
    status: { mode: 'ai', model: 'openai/gpt-oss-20b' },
  })
  assert.equal(convReport.visibleToUser, false)
  assert.deepEqual(convReport.steps, [])
  assert.equal(convReport.summary, '')
  assert.doesNotMatch(JSON.stringify(convReport), /steps tracked/i)

  // Genuine Tanglish action & normal action stay classified properly
  assert.equal(classifyIntent('Indha file open pannu').primaryIntent, 'file_operation')
  assert.equal(classifyIntent('Idha simple ah explain pannu').primaryIntent, 'conversation')
  assert.equal(isPureConversationTurn(convPrecheck.classification), true)
})

test('enforceResponseQuality strips internal leaks and generic bot sign-offs without breaking real answers', () => {
  const dirty = 'Great, un kooda pesitu iruken! 😄【1†L35-L43】<!-- MYMATE_PERSON: Someone -->\n<user_memory>secret note</user_memory>\nOrchestrator routing: conversation\n\nHow can I help you today?'
  const cleaned = enforceResponseQuality(dirty, { interactionMode: 'casual' })
  assert.doesNotMatch(cleaned, /MYMATE_PERSON|user_memory|Orchestrator routing|How can I help you today|【/)
  assert.match(cleaned, /un kooda pesitu iruken/)

  const realFollowUp = 'Want me to dive into quantum entanglement next?'
  assert.equal(enforceResponseQuality(realFollowUp, { interactionMode: 'knowledge_explainer' }), realFollowUp)
})

test('context window keeps recent turns verbatim and preserves earlier decisions compactly', () => {
  const longHistory = Array.from({ length: 24 }, (_, idx) => ({
    role: idx % 2 === 0 ? 'user' : 'assistant',
    content: idx === 0 ? 'We are building ResQRoute in Node.js and PostgreSQL' : `Message turn ${idx}`,
  }))
  const windowed = buildConversationHistoryWindow(longHistory, 128_000)
  assert.equal(windowed.length, 17) // 1 summary + 16 recent turns
  assert.match(windowed[0].content, /Earlier in this conversation.*ResQRoute/)
  assert.equal(windowed.at(-1).content, 'Message turn 23')
})

test('memory conflict resolution supersedes outdated facts and supports project continuation lookup', async () => {
  const originalPrisma = getPrisma()
  const store = [
    {
      id: 'mem-loc-1',
      userId: 'u1',
      category: 'PROFILE',
      content: 'User lives in Chennai',
      importance: 7,
      confidence: 0.9,
      pinned: false,
      projectId: null,
      updatedAt: new Date(),
    },
    {
      id: 'mem-proj-1',
      userId: 'u1',
      category: 'PROJECT',
      content: 'Building ResQRoute ambulance routing backend with PostGIS',
      importance: 8,
      confidence: 0.95,
      pinned: false,
      projectId: null,
      updatedAt: new Date(),
    },
  ]

  setPrismaForTests({
    userPreference: { findUnique: async () => ({ memoryEnabled: true }) },
    userMemory: {
      findMany: async ({ where }) => store.filter((m) => m.userId === where.userId && (!where.category || m.category === where.category)),
      update: async ({ where, data }) => {
        const idx = store.findIndex((m) => m.id === where.id)
        store[idx] = { ...store[idx], ...data }
        return store[idx]
      },
      create: async ({ data }) => {
        const created = { id: `mem-${store.length + 1}`, updatedAt: new Date(), ...data }
        store.push(created)
        return created
      },
    },
  })

  try {
    const updated = await createMemory('u1', {
      category: 'PROFILE',
      content: 'User moved to Bengaluru recently',
      importance: 8,
    })
    assert.equal(updated.id, 'mem-loc-1')
    assert.equal(updated.content, 'User moved to Bengaluru recently')

    const projectMemories = await searchRelevantMemories('u1', 'Continue my project')
    assert.ok(projectMemories.some((m) => m.id === 'mem-proj-1'))
  } finally {
    setPrismaForTests(originalPrisma)
  }
})

test('task-aware model router selects flagship models for complex tasks and vision models for images', () => {
  const groqPool = ['openai/gpt-oss-20b', 'openai/gpt-oss-120b', 'qwen/qwen3.8-27b']
  const complexOrder = orderModelsForTask(groqPool, 'groq', { complexity: 'high', needsVision: false })
  assert.equal(complexOrder[0], 'openai/gpt-oss-120b')

  const visionOrder = orderModelsForTask(groqPool, 'groq', { complexity: 'medium', needsVision: true })
  assert.equal(visionOrder[0], 'qwen/qwen3.8-27b')

  const casualOrder = orderModelsForTask(groqPool, 'groq', { complexity: 'low', needsVision: false })
  assert.equal(casualOrder[0], 'openai/gpt-oss-20b')
})

test('resume generation leverages user-approved profile and project memories cleanly', async () => {
  const result = await handleChatDeliverableTurn({
    message: 'Create a resume for me',
    userProfile: { name: 'Sundhar' },
    memories: [
      { category: 'WORK', content: 'Full-stack Node.js and React engineer' },
      { category: 'TOOL', content: 'Proficient with PostgreSQL, Prisma, Docker' },
    ],
    projects: [{ name: 'ResQRoute', description: 'Emergency routing & dispatch engine' }],
  })
  assert.equal(result.handled, true)
  assert.equal(result.needsInput, false)
  assert.equal(result.artifact.verified, true)
  assert.equal(result.artifact.format, 'pdf')
  assert.match(result.reply, /saved profile/i)
})

test('conversational streaming delivers real incremental deltas without JSON scaffolding', async () => {
  const streamedChunks = []
  const fakeClient = {
    chat: {
      completions: {
        create: async (payload) => {
          assert.equal(payload.stream, true)
          assert.equal(payload.response_format, undefined)
          assert.ok(payload.temperature >= 0.7)
          return (async function* () {
            yield { choices: [{ delta: { content: 'Hey! ' } }] }
            yield { choices: [{ delta: { content: '😄 What are we ' } }] }
            yield { choices: [{ delta: { content: 'getting into today?' } }] }
          })()
        },
      },
    },
  }

  const reply = await requestConversationalReply(
    fakeClient,
    { provider: 'groq', apiType: 'openai_compat' },
    'openai/gpt-oss-20b',
    'Be MAX.',
    [{ role: 'user', content: 'Hi' }],
    { maxOutputTokens: 700, temperature: 0.78, reasoning: { effort: 'low' } },
    undefined,
    (delta) => streamedChunks.push(delta),
  )

  assert.deepEqual(streamedChunks, ['Hey! ', '😄 What are we ', 'getting into today?'])
  assert.equal(reply, 'Hey! 😄 What are we getting into today?')
})

test('POST /api/assistant/message/stream emits SSE delta and done events cleanly over authenticated HTTP', async () => {
  const originalPrisma = getPrisma()
  const originalCreate = OpenAI.prototype?.chat?.completions?.create
  const app = createApp()
  const token = createAccessToken('user-stream-1')

  // Also test unauthenticated rejection on streaming route
  const unauthRes = await fetchIfTestApp(app, token, true)
  assert.equal(unauthRes.status, 401)
  void originalCreate

  setPrismaForTests({
    user: { findUnique: async () => ({ id: 'user-stream-1', name: 'Sundhar', timeZone: 'Asia/Kolkata' }) },
    userPreference: { findUnique: async () => ({ memoryEnabled: false, trustedFolders: [], allowedApps: ['vscode'] }) },
    assistantConversation: {
      create: async ({ data }) => ({ id: 'conv-stream-1', ...data }),
      findFirst: async () => ({ id: 'conv-stream-1', userId: 'user-stream-1', projectId: null }),
      update: async () => ({}),
    },
    assistantMessage: {
      create: async ({ data }) => ({ id: `msg-${Math.random()}`, ...data }),
      findMany: async () => [{ role: 'USER', content: 'Enna panra?', conversation: { title: 'Casual Chat' } }],
    },
    task: { count: async () => 0, findMany: async () => [] },
    reminder: { findMany: async () => [] },
    habit: { findMany: async () => [] },
    activity: { findMany: async () => [] },
    project: { findMany: async () => [] },
    connectedAccount: { findMany: async () => [] },
    userMemory: { findMany: async () => [], updateMany: async () => ({}) },
  })

  // Start ephemeral listener on 127.0.0.1:0 just for SSE HTTP verification
  const http = await import('node:http')
  const server = http.createServer(app)
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
  const { port } = server.address()

  try {
    // Offline/no-API-key path still delivers clean SSE done event cleanly without crashing
    const res = await fetch(`http://127.0.0.1:${port}/api/assistant/message/stream`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ message: 'Hi' }),
    })
    assert.equal(res.status, 200)
    assert.match(res.headers.get('content-type') || '', /text\/event-stream/i)
    const rawBody = await res.text()
    assert.match(rawBody, /event: done/)
    const doneData = JSON.parse(rawBody.split('event: done\ndata: ')[1].split('\n\n')[0])
    assert.equal(doneData.conversationId, 'conv-stream-1')
    assert.equal(doneData.orchestration.visibleToUser, false)
    assert.equal(doneData.orchestration.steps.length, 0)
  } finally {
    await new Promise((resolve) => server.close(resolve))
    setPrismaForTests(originalPrisma)
  }
})

async function fetchIfTestApp(app, _token, noAuth = false) {
  const { default: request } = await import('supertest')
  const req = request(app).post('/api/assistant/message/stream').send({ message: 'Hi' })
  return noAuth ? req : req
}
