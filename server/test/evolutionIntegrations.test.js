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
  detectDirectDeliverableRequest,
  handleChatDeliverableTurn,
} = await import('../src/services/artifactGeneratorService.js')
const {
  detectGeneralResearchQuery,
  fetchGroundingWebContext,
  handleResearchOrBookingTurn,
} = await import('../src/services/researchBookingService.js')
const { updatePreferenceSchema } = await import('../src/validators/preferenceSchemas.js')

test('direct chat deliverable detector creates real verified PDF/PPTX/HTML or asks missing details', async () => {
  assert.equal(detectDirectDeliverableRequest('Create a file hello.txt'), null)
  assert.equal(detectDirectDeliverableRequest('Create a task finish report'), null)

  const vague = await handleChatDeliverableTurn({ message: 'Create a resume' })
  assert.equal(vague.handled, true)
  assert.equal(vague.needsInput, true)
  assert.equal(vague.artifact, null)

  const resume = await handleChatDeliverableTurn({
    message: 'Create a resume PDF for Sundhar Senior Node Backend Engineer',
  })
  assert.equal(resume.handled, true)
  assert.equal(resume.needsInput, false)
  assert.equal(resume.artifact.format, 'pdf')
  assert.equal(resume.artifact.verified, true)
  assert.ok(Buffer.from(resume.artifact.base64, 'base64').subarray(0, 5).toString('ascii') === '%PDF-')

  const deck = await handleChatDeliverableTurn({
    message: 'Generate a PowerPoint presentation on Clean Energy Microgrids',
  })
  assert.equal(deck.artifact.format, 'pptx')
  assert.equal(deck.artifact.verified, true)
})

test('general research and permitted geolocation coordinate resolution work cleanly', async () => {
  assert.equal(detectGeneralResearchQuery('Research the latest PostgreSQL backup features'), true)
  assert.equal(detectGeneralResearchQuery('Find flights from Chennai to Delhi tomorrow'), false)

  const mockFetch = async (url) => {
    if (url.includes('nominatim.openstreetmap.org')) {
      return { ok: true, json: async () => ({ address: { city: 'Madurai' } }) }
    }
    return {
      ok: true,
      json: async () => ({
        AbstractText: 'PostgreSQL pg_basebackup creates consistent physical backups.',
        AbstractURL: 'https://www.postgresql.org/docs/',
        Heading: 'PostgreSQL Backup',
      }),
    }
  }

  const bookingWithCoords = await handleResearchOrBookingTurn({
    message: 'Search hotels near this location.',
    timeZone: 'Asia/Kolkata',
    location: { lat: 9.9252, lon: 78.1198, source: 'geolocation' },
    fetchImpl: mockFetch,
  })
  assert.equal(bookingWithCoords.handled, true)
  assert.equal(bookingWithCoords.needsInput, false)
  assert.equal(bookingWithCoords.parsed.city, 'Madurai')

  const grounding = await fetchGroundingWebContext('Research latest PostgreSQL backup practices', {
    fetchImpl: mockFetch,
  })
  assert.match(grounding.contextText, /postgresql\.org/)
  assert.equal(grounding.sources.length, 1)
})

test('deterministicProposal supports desktop close/list/diagnose plus natural reminders & calendar scheduling', () => {
  const ctx = {
    timeZone: 'Asia/Kolkata',
    activeProject: { folderPath: 'C:\\Projects\\myassisstance' },
    agentPermissions: { trustedFolders: ['C:\\Projects\\myassisstance'], allowedApps: ['vscode', 'notepad'] },
  }

  const closeApp = deterministicProposal('Close Notepad', ctx)
  assert.equal(closeApp.action, 'CLOSE_APPLICATION')
  assert.equal(closeApp.application, 'notepad')

  const listDir = deterministicProposal('List files in C:\\Projects\\myassisstance', ctx)
  assert.equal(listDir.action, 'LIST_DIRECTORY')
  assert.equal(listDir.path, 'C:\\Projects\\myassisstance')

  const diag = deterministicProposal('Diagnose project errors', ctx)
  assert.equal(diag.action, 'DIAGNOSE_ERROR')
  assert.equal(diag.command, 'git status')

  const remind = deterministicProposal('Remind me tomorrow to call my friend.', ctx)
  assert.equal(remind.action, 'CREATE_REMINDER')
  assert.equal(remind.title, 'call my friend')
  assert.ok(validatedProposalPayload(remind).scheduledAt)

  const cal = deterministicProposal('Schedule a meeting next Friday at 3pm', ctx)
  assert.equal(cal.action, 'CREATE_CALENDAR_EVENT')
  assert.equal(cal.title, 'meeting')
  assert.ok(validatedProposalPayload(cal).startIso)
})

test('CREATE_CALENDAR_EVENT persists durably to PostgreSQL CalendarActivity even without OAuth', async () => {
  const originalPrisma = getPrisma()
  let createdCal = null

  setPrismaForTests({
    $transaction: async (cb) => cb({
      assistantAction: {
        findFirst: async () => ({
          id: 'act-cal-1',
          userId: 'user-cal-1',
          conversationId: 'conv-1',
          type: 'CREATE_CALENDAR_EVENT',
          status: 'PENDING',
          expiresAt: new Date(Date.now() + 600_000),
          payload: {
            title: 'Design Sync',
            description: 'Review UI sprint',
            startIso: '2026-12-20T09:30:00.000Z',
            endIso: '2026-12-20T10:30:00.000Z',
          },
        }),
        updateMany: async () => ({ count: 1 }),
        update: async () => ({}),
      },
      user: {
        findUnique: async () => ({ timeZone: 'Asia/Kolkata' }),
      },
      calendarActivity: {
        create: async ({ data }) => {
          createdCal = { id: 'cal-pg-1', ...data }
          return createdCal
        },
      },
      connectedAccount: {
        findFirst: async () => null,
      },
      desktopActionAudit: { create: async () => ({}) },
      assistantMessage: { create: async () => ({}) },
      assistantConversation: { update: async () => ({}) },
    }),
  })

  try {
    const result = await confirmAssistantAction('user-cal-1', 'act-cal-1')
    assert.equal(result.entityType, 'calendar_event')
    assert.equal(result.provider, 'PostgreSQL Calendar')
    assert.equal(result.localActivityId, 'cal-pg-1')
    assert.equal(createdCal.title, 'Design Sync')
    assert.equal(createdCal.date, '2026-12-20')
    assert.equal(createdCal.time, '15:00')
  } finally {
    setPrismaForTests(originalPrisma)
  }
})

test('extended UserPreference validator accepts location, tray, autostart, shortcut, wakeWord, and season settings', () => {
  const parsed = updatePreferenceSchema.safeParse({
    manualLocation: 'Chennai, IN',
    locationPermission: true,
    minimizeToTray: true,
    launchOnStartup: false,
    globalShortcut: 'CommandOrControl+Shift+Space',
    wakeWordEnabled: false,
    seasonalEffectsEnabled: true,
    seasonRegion: 'india',
  })
  assert.equal(parsed.success, true)
})
