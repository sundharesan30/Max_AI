const test = require('node:test')
const assert = require('node:assert/strict')
const {
  collegeMailUrl,
  executeDesktopAction,
  googleSearchUrl,
  mailtoUrl,
  validatedDesktopAction,
  whatsappUrl,
  youtubeUrl,
} = require('../electron/desktopActions.cjs')

test('desktop application actions accept only the fixed allowlist and exact payload shape', () => {
  assert.deepEqual(
    validatedDesktopAction({ type: 'OPEN_APPLICATION', application: 'calculator' }),
    { type: 'OPEN_APPLICATION', application: 'calculator' },
  )
  assert.equal(validatedDesktopAction({ type: 'OPEN_APPLICATION', application: 'powershell' }), null)
  assert.equal(validatedDesktopAction({
    type: 'OPEN_APPLICATION',
    application: 'calculator',
    arguments: ['arbitrary'],
  }), null)
})

test('opening a Windows application uses an exact trusted executable path', async () => {
  const openedPaths = []
  const result = await executeDesktopAction(
    { type: 'OPEN_APPLICATION', application: 'calculator' },
    {
      openPath: async (value) => {
        openedPaths.push(value)
        return ''
      },
      openExternal: async () => {},
    },
    'C:\\Windows',
  )

  assert.deepEqual(openedPaths, ['C:\\Windows\\System32\\calc.exe'])
  assert.equal(result.executed, true)
  assert.equal(result.application, 'calculator')
})

test('email actions create an encoded draft and never receive a send operation', async () => {
  const action = {
    type: 'COMPOSE_EMAIL',
    recipient: 'guide@example.com',
    subject: 'Project review',
    body: 'Can we meet tomorrow?\nThank you.',
  }
  const url = mailtoUrl(action)
  assert.match(url, /^mailto:guide%40example\.com\?/)
  assert.match(url, /subject=Project\+review/)
  assert.match(url, /body=Can\+we\+meet\+tomorrow%3F%0AThank\+you\./)

  const opened = []
  const result = await executeDesktopAction(action, {
    openPath: async () => '',
    openExternal: async (...args) => opened.push(args),
  })
  assert.deepEqual(opened, [[url, { activate: true, logUsage: false }]])
  assert.equal(result.executed, true)
  assert.match(result.label, /email draft/i)
})

test('college mail opens only a fixed provider inbox through Firefox', async () => {
  const action = {
    type: 'OPEN_COLLEGE_MAIL',
    provider: 'gmail',
    account: 'student@college.edu',
  }
  assert.deepEqual(validatedDesktopAction(action), action)
  assert.equal(
    collegeMailUrl(action),
    'https://mail.google.com/mail/u/0/?authuser=student%40college.edu#inbox',
  )
  assert.equal(
    collegeMailUrl({ ...action, provider: 'outlook' }),
    'https://outlook.office.com/mail/?login_hint=student%40college.edu',
  )
  assert.equal(validatedDesktopAction({ ...action, provider: 'custom' }), null)
  assert.equal(validatedDesktopAction({ ...action, url: 'https://evil.example' }), null)

  const opened = []
  const result = await executeDesktopAction(
    action,
    {
      openPath: async () => '',
      openExternal: async () => {},
    },
    'C:\\Windows',
    {
      openFirefox: async (url) => opened.push(url),
    },
  )
  assert.deepEqual(opened, [collegeMailUrl(action)])
  assert.equal(result.executed, true)
  assert.match(result.label, /Firefox/i)
})

test('email actions reject missing fields and unexpected renderer data', () => {
  assert.equal(validatedDesktopAction({
    type: 'COMPOSE_EMAIL',
    recipient: 'guide@example.com',
    subject: '',
    body: 'Hello',
  }), null)
  assert.equal(validatedDesktopAction({
    type: 'COMPOSE_EMAIL',
    recipient: 'guide@example.com',
    subject: 'Hello',
    body: 'Hello',
    sendImmediately: true,
  }), null)
})

test('Google and YouTube actions build only fixed provider URLs', async () => {
  assert.equal(
    googleSearchUrl('AI safety & privacy'),
    'https://www.google.com/search?q=AI+safety+%26+privacy',
  )
  assert.equal(
    youtubeUrl('OpenAI channel'),
    'https://www.youtube.com/results?search_query=OpenAI+channel',
  )
  assert.equal(youtubeUrl(''), 'https://www.youtube.com/')

  const opened = []
  const shellApi = {
    openPath: async () => '',
    openExternal: async (url) => opened.push(url),
  }
  await executeDesktopAction({ type: 'WEB_SEARCH', query: 'React hooks' }, shellApi)
  await executeDesktopAction({ type: 'OPEN_YOUTUBE', query: 'OpenAI channel' }, shellApi, process.env.SystemRoot, {
    resolveYoutubeUrl: async (query) => youtubeUrl(query),
  })
  assert.deepEqual(opened, [
    'https://www.google.com/search?q=React+hooks',
    'https://www.youtube.com/results?search_query=OpenAI+channel',
  ])
  assert.equal(validatedDesktopAction({ type: 'WEB_SEARCH', query: 'test', url: 'https://evil.example' }), null)
})

test('WhatsApp actions require a numeric international destination and open only a draft', async () => {
  const action = {
    type: 'COMPOSE_WHATSAPP',
    phone: '919876543210',
    message: 'Class starts at 9 AM.',
  }
  assert.equal(
    whatsappUrl(action),
    'https://wa.me/919876543210?text=Class+starts+at+9+AM.',
  )
  assert.deepEqual(validatedDesktopAction(action), action)
  assert.equal(validatedDesktopAction({ ...action, phone: 'Sundhar' }), null)
  assert.equal(validatedDesktopAction({ ...action, sendImmediately: true }), null)

  const opened = []
  const result = await executeDesktopAction(action, {
    openPath: async () => '',
    openExternal: async (...args) => opened.push(args),
  })
  assert.deepEqual(opened, [[whatsappUrl(action), { activate: true, logUsage: false }]])
  assert.match(result.label, /WhatsApp message draft/i)
})
