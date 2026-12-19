import test from 'node:test'
import assert from 'node:assert/strict'
import {
  executeApprovedDesktopAction,
  formatDesktopOutcomeReply,
  getDesktopCameraAccess,
  getDesktopMicrophoneAccess,
  openDesktopCameraSettings,
  openDesktopMicrophoneSettings,
  prepareApprovedDesktopAction,
  reloadDesktopApplication,
} from '../src/services/desktopService.js'

test('desktop refresh uses the narrow Electron reload bridge', async () => {
  const originalWindow = globalThis.window
  let bridgeCalls = 0
  let browserCalls = 0
  globalThis.window = {
    mymateDesktop: {
      reloadWindow: async () => {
        bridgeCalls += 1
        return true
      },
    },
    location: {
      reload: () => { browserCalls += 1 },
    },
  }

  try {
    assert.equal(await reloadDesktopApplication(), true)
    assert.equal(bridgeCalls, 1)
    assert.equal(browserCalls, 0)
  } finally {
    globalThis.window = originalWindow
  }
})

test('web preview refresh falls back to the current page reload', () => {
  const originalWindow = globalThis.window
  let browserCalls = 0
  globalThis.window = {
    location: {
      reload: () => { browserCalls += 1 },
    },
  }

  try {
    assert.equal(reloadDesktopApplication(), true)
    assert.equal(browserCalls, 1)
  } finally {
    globalThis.window = originalWindow
  }
})

test('approved desktop actions use only the narrow Electron bridge', async () => {
  const originalWindow = globalThis.window
  const calls = []
  globalThis.window = {
    mymateDesktop: {
      executeApprovedAction: async (action) => {
        calls.push(action)
        return { executed: true, label: 'Calculator' }
      },
    },
  }

  try {
    const action = { type: 'OPEN_APPLICATION', application: 'calculator' }
    assert.deepEqual(await executeApprovedDesktopAction(action), { executed: true, label: 'Calculator' })
    assert.deepEqual(calls, [action])
  } finally {
    globalThis.window = originalWindow
  }
})

test('college mail preferences resolve to an exact provider action before IPC', () => {
  assert.deepEqual(
    prepareApprovedDesktopAction(
      { type: 'OPEN_COLLEGE_MAIL', provider: 'DEFAULT' },
      { collegeMailProvider: 'outlook', collegeMailAccount: 'Student@College.edu' },
    ),
    {
      type: 'OPEN_COLLEGE_MAIL',
      provider: 'outlook',
      account: 'student@college.edu',
    },
  )
  assert.deepEqual(
    prepareApprovedDesktopAction(
      { type: 'OPEN_COLLEGE_MAIL', provider: 'GMAIL' },
      { collegeMailProvider: 'outlook', collegeMailAccount: 'not an email' },
    ),
    {
      type: 'OPEN_COLLEGE_MAIL',
      provider: 'gmail',
      account: '',
    },
  )
})

test('microphone recovery uses only the narrow Electron bridge', async () => {
  const originalWindow = globalThis.window
  let settingsCalls = 0
  globalThis.window = {
    mymateDesktop: {
      getMicrophoneAccess: async () => 'denied',
      openMicrophoneSettings: async () => {
        settingsCalls += 1
        return true
      },
    },
  }

  try {
    assert.equal(await getDesktopMicrophoneAccess(), 'denied')
    assert.equal(await openDesktopMicrophoneSettings(), true)
    assert.equal(settingsCalls, 1)
  } finally {
    globalThis.window = originalWindow
  }
})

test('web previews do not invent desktop microphone permission', async () => {
  const originalWindow = globalThis.window
  globalThis.window = {}
  try {
    assert.equal(await getDesktopMicrophoneAccess(), 'unknown')
    assert.equal(await openDesktopMicrophoneSettings(), false)
  } finally {
    globalThis.window = originalWindow
  }
})

test('camera access uses only the narrow Electron bridge', async () => {
  const originalWindow = globalThis.window
  let settingsCalls = 0
  globalThis.window = {
    mymateDesktop: {
      getCameraAccess: async () => 'granted',
      openCameraSettings: async () => {
        settingsCalls += 1
        return true
      },
    },
  }
  try {
    assert.equal(await getDesktopCameraAccess(), 'granted')
    assert.equal(await openDesktopCameraSettings(), true)
    assert.equal(settingsCalls, 1)
  } finally {
    globalThis.window = originalWindow
  }
})

test('formatDesktopOutcomeReply formats directory listings, organized folders, and diagnostic command output cleanly', () => {
  const listed = formatDesktopOutcomeReply({
    executed: true,
    type: 'LIST_DIRECTORY',
    path: 'C:\\Projects\\demo',
    items: [{ name: 'src', kind: 'directory' }, { name: 'README.md', kind: 'file' }],
  })
  assert.match(listed, /Listed \*\*C:\\Projects\\demo\*\*/)
  assert.match(listed, /`src`/)

  const organized = formatDesktopOutcomeReply({
    executed: true,
    type: 'ORGANIZE_FOLDER',
    path: 'C:\\Users\\me\\Downloads',
    movedCount: 3,
    categories: { Documents: 2, Images: 1 },
  })
  assert.match(organized, /Organized \*\*3\*\* files/)

  const diagnosed = formatDesktopOutcomeReply({
    executed: true,
    type: 'DIAGNOSE_ERROR',
    cwd: 'C:\\Projects\\demo',
    command: 'npm test',
    exitCode: 0,
    stdout: 'All 42 tests passed',
  })
  assert.match(diagnosed, /Command `npm test`/)
  assert.match(diagnosed, /exited with code \*\*0\*\*/)
})
