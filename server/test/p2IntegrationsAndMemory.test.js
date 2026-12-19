import test from 'node:test'
import assert from 'node:assert/strict'
import { configureTestEnvironment } from '../test-support/setup.js'

configureTestEnvironment()

const { getPrisma, setPrismaForTests } = await import('../src/config/database.js')
const {
  confirmAssistantAction,
  deterministicProposal,
  validatedProposalPayload,
} = await import('../src/services/assistantService.js')
const {
  fetchGroundingWebContext,
  parseGoogleNewsRss,
  performWebResearch,
} = await import('../src/services/researchBookingService.js')
const {
  createMemory,
  detectMemoryConflictSlot,
  searchRelevantMemories,
} = await import('../src/services/memoryService.js')
const {
  classifyIntent,
  evaluateOrchestrationPermissions,
  permissionCategoryForAction,
} = await import('../src/services/orchestratorService.js')

test('multi-source web research parses Google News RSS, falls back on provider 429, deduplicates URLs, and honors abort', async () => {
  const sampleXml = `<?xml version="1.0" encoding="UTF-8"?>
    <rss><channel>
      <item>
        <title>India clinch thrilling ODI series win</title>
        <link>https://news.google.com/rss/articles/CBMi123</link>
        <pubDate>Wed, 16 Dec 2026 09:30:00 GMT</pubDate>
        <source url="https://www.espncricinfo.com">ESPNcricinfo</source>
        <description><![CDATA[<b>India</b> sealed the series victory in Chennai.]]></description>
      </item>
      <item>
        <title>Unsafe local URL should be stripped</title>
        <link>http://localhost:8080/internal</link>
      </item>
    </rss>`
  const parsedRss = parseGoogleNewsRss(sampleXml, 4)
  assert.equal(parsedRss.length, 1)
  assert.equal(parsedRss[0].sourceName, 'ESPNcricinfo')
  assert.equal(parsedRss[0].publishedAt, 'Wed, 16 Dec 2026 09:30:00 GMT')
  assert.doesNotMatch(parsedRss[0].snippet, /<b>/)

  const mockFetch = async (url) => {
    if (url.includes('api.search.brave.com')) {
      return { ok: false, status: 429 }
    }
    if (url.includes('news.google.com/rss/search')) {
      return { ok: true, status: 200, text: async () => sampleXml }
    }
    if (url.includes('en.wikipedia.org/w/api.php')) {
      return {
        ok: true,
        status: 200,
        json: async () => ({
          query: {
            search: [
              { title: 'Board of Control for Cricket in India', snippet: '<span>Governing body</span> for cricket in India.', timestamp: '2026-12-15T10:00:00Z' },
            ],
          },
        }),
      }
    }
    return {
      ok: true,
      status: 200,
      json: async () => ({ AbstractText: '', RelatedTopics: [] }),
    }
  }

  const res = await performWebResearch('India cricket latest score', {
    env: { BRAVE_SEARCH_API_KEY: 'test-brave' },
    fetchImpl: mockFetch,
  })
  assert.equal(res.liveDataAvailable, true)
  assert.equal(res.provider, 'multi_source')
  assert.deepEqual(res.providersUsed, ['google_news', 'wikipedia'])
  assert.equal(res.failedProviders[0].provider, 'brave')
  assert.equal(res.results.length, 2)

  const grounding = await fetchGroundingWebContext('What is the latest score for India cricket?', {
    env: { BRAVE_SEARCH_API_KEY: 'test-brave' },
    fetchImpl: mockFetch,
    force: true,
  })
  assert.equal(grounding.sources.length, 2)
  assert.match(grounding.contextText, /ESPNcricinfo/)
  assert.match(grounding.contextText, /wikipedia\.org/)

  const ac = new AbortController()
  ac.abort()
  await assert.rejects(
    () => performWebResearch('India cricket latest score', { fetchImpl: mockFetch, signal: ac.signal }),
    (err) => err.name === 'AbortError',
  )
})

test('email workflows disclose unconfigured OAuth honestly and propose READ_EMAILS only when connected', () => {
  const unconfigured = deterministicProposal('Check my unread emails', {
    connectedServices: [
      { provider: 'GOOGLE', connected: false, oauthConfigured: false, requiredEnvVars: ['GOOGLE_OAUTH_CLIENT_ID', 'GOOGLE_OAUTH_CLIENT_SECRET'] },
      { provider: 'MICROSOFT', connected: false, oauthConfigured: false, requiredEnvVars: ['MICROSOFT_OAUTH_CLIENT_ID', 'MICROSOFT_OAUTH_CLIENT_SECRET'] },
    ],
  })
  assert.equal(unconfigured.action, 'NONE')
  assert.match(unconfigured.reply, /GOOGLE_OAUTH_CLIENT_ID/)
  assert.match(unconfigured.reply, /not configured/i)

  const connected = deterministicProposal('Summarize my unread Gmail emails from Rahul', {
    agentPermissions: { autoApproveLowRisk: true },
    connectedServices: [
      { provider: 'GOOGLE', connected: true, oauthConfigured: true, email: 'sundhar@example.com' },
    ],
  })
  assert.equal(connected.action, 'READ_EMAILS')
  assert.equal(connected.mailProvider, 'GMAIL')
  assert.match(connected.query, /Rahul/i)
  assert.equal(validatedProposalPayload(connected).provider, 'GOOGLE')

  const emailClass = classifyIntent('Send an email to rahul@example.com saying hi')
  const sendPerm = evaluateOrchestrationPermissions(
    emailClass,
    { agentPermissions: { autoApproveLowRisk: true, allowAppWebsiteLaunch: true } },
    { action: 'SEND_EMAIL' },
  )
  assert.equal(sendPerm.approvalRequired, true)
  assert.equal(permissionCategoryForAction('SEND_EMAIL'), 'high_risk')
})

test('confirmAssistantAction executes LIST_CALENDAR_EVENTS and WEB_RESEARCH returning serverToolObservation', async () => {
  const originalPrisma = getPrisma()
  const nowIso = new Date(Date.now() + 3_600_000).toISOString()

  setPrismaForTests({
    $transaction: async (cb) => cb({
      assistantAction: {
        findFirst: async ({ where }) => (
          where.id === 'act-cal-list'
            ? {
              id: 'act-cal-list',
              userId: 'user-p2',
              conversationId: 'conv-p2',
              type: 'LIST_CALENDAR_EVENTS',
              status: 'PENDING',
              expiresAt: new Date(Date.now() + 600_000),
              payload: { maxResults: 10 },
            }
            : null
        ),
        updateMany: async () => ({ count: 1 }),
        update: async () => ({}),
      },
      user: { findUnique: async () => ({ timeZone: 'Asia/Kolkata' }) },
      calendarActivity: {
        findMany: async () => [{ id: 'ev-1', title: 'Architecture Review', date: '2026-12-17', time: '16:00', details: 'P2 check' }],
      },
      task: {
        findMany: async () => [{ title: 'Ship P2 tests', dueDate: new Date('2026-12-17T00:00:00Z'), priority: 'HIGH' }],
      },
      reminder: {
        findMany: async () => [{ title: 'Call Alex', scheduledAt: new Date(nowIso), repeat: 'NONE' }],
      },
      connectedAccount: { findFirst: async () => null },
      desktopActionAudit: { create: async () => ({}) },
      assistantMessage: { create: async () => ({}) },
      assistantConversation: { update: async () => ({}) },
    }),
  })

  try {
    const confirmed = await confirmAssistantAction('user-p2', 'act-cal-list', { silentMessage: true })
    assert.equal(confirmed.entityType, 'calendar_list')
    assert.equal(confirmed.provider, 'PostgreSQL Calendar')
    assert.equal(confirmed.serverToolObservation.actionType, 'LIST_CALENDAR_EVENTS')
    assert.equal(confirmed.serverToolObservation.status, 'executed')
    assert.match(confirmed.serverToolObservation.summary, /Architecture Review/)
    assert.match(confirmed.serverToolObservation.summary, /Ship P2 tests/)
    assert.match(confirmed.serverToolObservation.summary, /Call Alex/)
  } finally {
    setPrismaForTests(originalPrisma)
  }
})

test('memory conflict resolution supersedes multiple stale duplicates and smart ranking prioritizes project, recency, and confidence', async () => {
  const originalPrisma = getPrisma()
  assert.equal(detectMemoryConflictSlot('TOOL', 'Primary editor is VS Code'), 'preferred_editor')
  assert.equal(detectMemoryConflictSlot('PREFERENCE', 'Prefers concise answers'), 'response_length')
  assert.equal(detectMemoryConflictSlot('PROJECT', 'Project tech stack uses PostgreSQL'), 'project_stack')

  let updatedArgs = null
  let deletedIds = null

  setPrismaForTests({
    userMemory: {
      async findMany() {
        return [
          {
            id: 'old-editor-1',
            userId: 'user-mem',
            category: 'TOOL',
            content: 'Primary editor is Vim',
            importance: 6,
            confidence: 0.7,
            pinned: false,
            updatedAt: new Date(Date.now() - 40 * 86_400_000),
          },
          {
            id: 'old-editor-2',
            userId: 'user-mem',
            category: 'TOOL',
            content: 'Primary editor is Sublime Text',
            importance: 5,
            confidence: 0.6,
            pinned: false,
            updatedAt: new Date(Date.now() - 80 * 86_400_000),
          },
        ]
      },
      async update(args) {
        updatedArgs = args
        return { id: args.where.id, ...args.data }
      },
      async deleteMany({ where }) {
        deletedIds = where.id.in
        return { count: deletedIds.length }
      },
    },
  })

  try {
    const resolved = await createMemory('user-mem', {
      category: 'TOOL',
      content: 'Primary editor is VS Code',
      importance: 8,
      confidence: 0.95,
    })
    assert.equal(updatedArgs.where.id, 'old-editor-1')
    assert.equal(resolved.content, 'Primary editor is VS Code')
    assert.deepEqual(deletedIds, ['old-editor-2'])

    const rankedList = [
      {
        id: 'mem-low-conf',
        category: 'WORK',
        content: 'Might use Eclipse for backend workspace',
        importance: 7,
        confidence: 0.25,
        pinned: false,
        projectId: null,
        updatedAt: new Date(),
      },
      {
        id: 'mem-stale-work',
        category: 'WORK',
        content: 'Previous workspace editor preference note',
        importance: 6,
        confidence: 0.9,
        pinned: false,
        projectId: null,
        updatedAt: new Date(Date.now() - 120 * 86_400_000),
      },
      {
        id: 'mem-other-proj',
        category: 'PROJECT',
        content: 'Mobile app workspace stack Flutter',
        importance: 9,
        confidence: 1.0,
        pinned: false,
        projectId: 'proj-other',
        updatedAt: new Date(),
      },
      {
        id: 'mem-active-proj',
        category: 'PROJECT',
        content: 'MAX desktop workspace stack React Electron PostgreSQL',
        importance: 8,
        confidence: 0.98,
        pinned: false,
        projectId: 'proj-max',
        updatedAt: new Date(),
      },
    ]

    setPrismaForTests({
      userMemory: {
        async findMany() { return rankedList },
      },
    })

    const relevant = await searchRelevantMemories('user-mem', 'Continue work on workspace stack', {
      limit: 5,
      projectId: 'proj-max',
      projectName: 'MAX',
    })
    assert.equal(relevant[0].id, 'mem-active-proj')
    assert.equal(relevant.some((m) => m.id === 'mem-other-proj'), false)
    assert.equal(relevant.some((m) => m.id === 'mem-low-conf'), false)
  } finally {
    setPrismaForTests(originalPrisma)
  }
})
