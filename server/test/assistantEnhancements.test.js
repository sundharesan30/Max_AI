import test from 'node:test'
import assert from 'node:assert/strict'
import { configureTestEnvironment } from '../test-support/setup.js'
import { analyzeImageAttachment } from '../src/services/assistantAttachmentService.js'

configureTestEnvironment()
const {
  deterministicProposal,
  normalizeAssistantCommand,
  validatedProposalPayload,
} = await import('../src/services/assistantService.js')

const imageAttachment = {
  kind: 'image',
  name: 'college-timetable.png',
  mimeType: 'image/png',
  size: 3,
  dataUrl: 'data:image/png;base64,YWJj',
}

test('Groq image analysis uses non-reasoning chat vision and preserves timetable details', async () => {
  let visionRequest = null
  const client = {
    responses: {
      create: async () => {
        throw new Error('Responses fallback should not be called')
      },
    },
    chat: {
      completions: {
        create: async (request) => {
          visionRequest = request
          return {
            choices: [{
              message: {
                content: 'Monday, DBMS, 09:00 to 10:00',
              },
            }],
          }
        },
      },
    },
  }

  const result = await analyzeImageAttachment(
    client,
    'qwen/qwen3.6-27b',
    imageAttachment,
    'Create period-wise reminders',
    'groq',
  )

  assert.match(result, /Monday, DBMS, 09:00 to 10:00/)
  assert.equal(visionRequest.model, 'qwen/qwen3.6-27b')
  assert.equal(visionRequest.reasoning_effort, 'none')
  assert.equal(visionRequest.reasoning_format, 'hidden')
  assert.equal(visionRequest.messages[1].content[1].image_url.url, imageAttachment.dataUrl)
})

test('Groq image rate limits are preserved without making a wasteful fallback request', async () => {
  let fallbackCalled = false
  const error = new Error('Rate limit')
  error.status = 429
  const client = {
    responses: {
      create: async () => {
        fallbackCalled = true
        return { output_text: 'Unexpected fallback' }
      },
    },
    chat: {
      completions: {
        create: async () => { throw error },
      },
    },
  }

  await assert.rejects(
    () => analyzeImageAttachment(client, 'qwen/qwen3.6-27b', imageAttachment, 'Read it', 'groq'),
    (received) => received === error,
  )
  assert.equal(fallbackCalled, false)
})

test('Groq vision uses the Responses fallback only for compatibility errors', async () => {
  let fallbackRequest = null
  const compatibilityError = new Error('Unsupported input shape')
  compatibilityError.status = 400
  const client = {
    chat: { completions: { create: async () => { throw compatibilityError } } },
    responses: {
      create: async (request) => {
        fallbackRequest = request
        return { output_text: 'Tuesday, Operating Systems, 11:00 to 12:00' }
      },
    },
  }

  const result = await analyzeImageAttachment(
    client,
    'qwen/qwen3.6-27b',
    imageAttachment,
    'Read timetable',
    'groq',
  )

  assert.match(result, /Operating Systems/)
  assert.equal(fallbackRequest.reasoning.effort, 'none')
})

test('timetable reminder batches are bounded and validated as one confirmable action', () => {
  const payload = validatedProposalPayload({
    action: 'CREATE_REMINDERS',
    reminders: [
      {
        title: 'DBMS class',
        description: 'Monday period · 09:00–10:00',
        scheduledAt: '2026-08-03T09:00:00+05:30',
        repeat: 'WEEKLY',
      },
      {
        title: 'Computer Networks class',
        description: 'Monday period · 10:00–11:00',
        scheduledAt: '2026-08-03T10:00:00+05:30',
        repeat: 'WEEKLY',
      },
    ],
  })

  assert.equal(payload.reminders.length, 2)
  assert.equal(payload.reminders[0].repeat, 'WEEKLY')
  assert.throws(
    () => validatedProposalPayload({ action: 'CREATE_REMINDERS', reminders: [] }),
    /incomplete or invalid/i,
  )
})

test('desktop application requests create a confirmable allowlisted proposal', () => {
  const proposal = deterministicProposal('Open calculator', {})
  assert.equal(proposal.action, 'OPEN_APPLICATION')
  assert.equal(proposal.application, 'calculator')
  assert.deepEqual(validatedProposalPayload(proposal), { application: 'calculator' })

  const unknown = deterministicProposal('Open PowerShell', {})
  assert.equal(unknown.action, 'NONE')
  assert.match(unknown.reply, /command shells|cannot be opened/i)
  assert.throws(
    () => validatedProposalPayload({ action: 'OPEN_APPLICATION', application: 'powershell' }),
    /incomplete or invalid/i,
  )
})

test('college mail requests create a provider-safe Firefox inbox action', () => {
  const configured = deterministicProposal('Open my mail', {})
  assert.equal(configured.action, 'OPEN_COLLEGE_MAIL')
  assert.equal(configured.mailProvider, 'DEFAULT')
  assert.deepEqual(validatedProposalPayload(configured), { provider: 'DEFAULT' })

  const gmail = deterministicProposal('Open my college Gmail in Firefox', {})
  assert.equal(gmail.action, 'OPEN_COLLEGE_MAIL')
  assert.deepEqual(validatedProposalPayload(gmail), { provider: 'GMAIL' })

  const outlook = deterministicProposal('Check my Outlook inbox', {})
  assert.equal(outlook.action, 'OPEN_COLLEGE_MAIL')
  assert.deepEqual(validatedProposalPayload(outlook), { provider: 'OUTLOOK' })

  assert.throws(
    () => validatedProposalPayload({ action: 'OPEN_COLLEGE_MAIL', mailProvider: 'CUSTOM' }),
    /incomplete or invalid/i,
  )
})

test('email requests prepare a draft and require complete bounded fields', () => {
  const proposal = deterministicProposal(
    'Send an email to guide@example.com subject Project review body Can we meet tomorrow',
    {},
  )
  assert.equal(proposal.action, 'COMPOSE_EMAIL')
  assert.deepEqual(validatedProposalPayload(proposal), {
    recipient: 'guide@example.com',
    subject: 'Project review',
    body: 'Can we meet tomorrow',
  })
  assert.match(proposal.reply, /press Send/i)
  assert.throws(
    () => validatedProposalPayload({
      action: 'COMPOSE_EMAIL',
      recipient: 'not-an-email',
      subject: 'Hello',
      body: 'Hello',
    }),
    /incomplete or invalid/i,
  )
})

test('Google and YouTube requests create bounded provider-specific actions', () => {
  const google = deterministicProposal('Search React hooks on the net', {})
  assert.equal(google.action, 'WEB_SEARCH')
  assert.deepEqual(validatedProposalPayload(google), { query: 'React hooks' })

  const youtube = deterministicProposal('Open the OpenAI channel on YouTube', {})
  assert.equal(youtube.action, 'OPEN_YOUTUBE')
  assert.deepEqual(validatedProposalPayload(youtube), { query: 'OpenAI channel' })

  assert.throws(
    () => validatedProposalPayload({ action: 'WEB_SEARCH', query: '' }),
    /incomplete or invalid/i,
  )
})

test('Hey Max wake phrases use the same deterministic action pipeline', () => {
  assert.equal(normalizeAssistantCommand('Hey Max, please open calculator'), 'open calculator')
  assert.equal(normalizeAssistantCommand('Okay Max: search AI news on Google'), 'search AI news on Google')
  assert.equal(normalizeAssistantCommand('Open calculator'), 'Open calculator')

  const application = deterministicProposal('Hey Max, open calculator', {})
  assert.equal(application.action, 'OPEN_APPLICATION')
  assert.equal(application.application, 'calculator')

  const blockedApplication = deterministicProposal('Hey Max, open PowerShell', {})
  assert.equal(blockedApplication.action, 'NONE')
  assert.match(blockedApplication.reply, /command shells|cannot be opened/i)

  const search = deterministicProposal('Okay Max, search latest AI news on Google', {})
  assert.equal(search.action, 'WEB_SEARCH')
  assert.equal(search.query, 'latest AI news')

  const onlyWakePhrase = deterministicProposal('Hey Max', {})
  assert.equal(onlyWakePhrase.action, 'NONE')
  assert.match(onlyWakePhrase.reply, /listening/i)
})

test('voice-friendly YouTube commands extract the requested media', () => {
  for (const [command, query] of [
    ['Hey Max open YouTube and play Tamil songs', 'Tamil songs'],
    ['Okay Max, play Anirudh songs on YouTube', 'Anirudh songs'],
    ['YouTube play lo-fi study music', 'lo-fi study music'],
    ['Listen to relaxing piano music', 'relaxing piano music'],
    ['Open YouTube, play Anbinu Maidan songs.', 'Anbinu Maidan songs'],
    ['Hey Max, open my YouTube and play Tamil songs', 'Tamil songs'],
    ['Open YouTube to play Anirudh songs', 'Anirudh songs'],
    ['Please open the YouTube, then play Leo songs', 'Leo songs'],
  ]) {
    const proposal = deterministicProposal(command, {})
    assert.equal(proposal.action, 'OPEN_YOUTUBE')
    assert.deepEqual(validatedProposalPayload(proposal), { query })
  }
})

test('WhatsApp requests require a phone number and remain a confirmed draft action', () => {
  const proposal = deterministicProposal(
    'Send a WhatsApp message to +91 98765 43210 saying Class starts at 9 AM',
    {},
  )
  assert.equal(proposal.action, 'COMPOSE_WHATSAPP')
  assert.deepEqual(validatedProposalPayload(proposal), {
    phone: '919876543210',
    message: 'Class starts at 9 AM',
  })
  assert.match(proposal.reply, /press Send/i)

  const missingPhone = deterministicProposal(
    'Send a WhatsApp message to Sundhar saying I will be late',
    {},
  )
  assert.equal(missingPhone.action, 'NONE')
  assert.match(missingPhone.reply, /international phone number/i)
})
