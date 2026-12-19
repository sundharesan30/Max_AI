import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { createRequire } from 'node:module'
import { containsWakePhrase, extractCommandAfterWakePhrase, isLocalWakeWordSupported } from '../src/utils/wakeWord.js'

const require = createRequire(import.meta.url)
const {
  ALLOWED_GLOBAL_SHORTCUTS,
  createBackgroundRunner,
  isWithinQuietHours,
  sanitizeBackgroundConfig,
} = require('../electron/backgroundRunner.cjs')

test('sanitizeBackgroundConfig restricts global shortcuts to safe presets and defaults tray on', () => {
  assert.deepEqual(sanitizeBackgroundConfig({}), {
    minimizeToTray: true,
    launchOnStartup: false,
    globalShortcut: 'Alt+Space',
    backgroundActivityEnabled: true,
    quietHoursEnabled: false,
    quietHoursStart: '22:00',
    quietHoursEnd: '07:00',
  })
  assert.equal(sanitizeBackgroundConfig({ globalShortcut: 'Ctrl+Alt+Delete' }).globalShortcut, 'Alt+Space')
  assert.ok(ALLOWED_GLOBAL_SHORTCUTS.has('CommandOrControl+Shift+Space'))
})

test('backgroundRunner persists state, marks interrupted tasks on restart recovery, and supports cancel & shutdown', () => {
  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'mymate-bg-test-'))
  try {
    const notifications = []
    let appliedStartup = null
    let appliedShortcut = null

    const runner1 = createBackgroundRunner({
      stateDir: tempDir,
      notify: (n) => notifications.push(n),
      applyAutostart: (flag) => { appliedStartup = flag },
      applyShortcut: (sc) => { appliedShortcut = sc; return true },
    })
    runner1.load()
    runner1.updateConfig({ launchOnStartup: true, globalShortcut: 'CommandOrControl+Shift+Space' })
    assert.equal(appliedStartup, true)
    assert.equal(appliedShortcut, 'CommandOrControl+Shift+Space')

    const t1 = runner1.registerTask({ title: 'Research flights', detail: 'Step 1' })
    assert.equal(runner1.getStatus().activeCount, 1)

    // Simulate abrupt restart without calling shutdown(): reload from disk
    const notificationsRestart = []
    const runner2 = createBackgroundRunner({
      stateDir: tempDir,
      notify: (n) => notificationsRestart.push(n),
    })
    const recovered = runner2.load()
    assert.equal(recovered.recoveredCount, 1)
    assert.equal(recovered.tasks[0].id, t1.id)
    assert.equal(recovered.tasks[0].status, 'needs_approval')
    assert.equal(notificationsRestart.length, 1)

    // Active cancellation and shutdown cleanup
    const t2 = runner2.registerTask({ title: 'Generate PDF resume' })
    assert.equal(t2.signal.aborted, false)
    assert.equal(runner2.cancelTask(t2.id), true)
    assert.equal(t2.signal.aborted, true)
    assert.equal(runner2.getStatus().tasks.find((t) => t.id === t2.id).status, 'cancelled')

    const t3 = runner2.registerTask({ title: 'Background summary' })
    runner2.shutdown()
    assert.equal(t3.signal.aborted, true)
  } finally {
    fs.rmSync(tempDir, { recursive: true, force: true })
  }
})

test('background quiet hours handle both same-day and overnight windows', () => {
  assert.equal(isWithinQuietHours(new Date(2026, 0, 1, 23, 30), { quietHoursEnabled: true, quietHoursStart: '22:00', quietHoursEnd: '07:00' }), true)
  assert.equal(isWithinQuietHours(new Date(2026, 0, 2, 6, 59), { quietHoursEnabled: true, quietHoursStart: '22:00', quietHoursEnd: '07:00' }), true)
  assert.equal(isWithinQuietHours(new Date(2026, 0, 2, 7, 0), { quietHoursEnabled: true, quietHoursStart: '22:00', quietHoursEnd: '07:00' }), false)
  assert.equal(isWithinQuietHours(new Date(2026, 0, 1, 13, 0), { quietHoursEnabled: true, quietHoursStart: '12:00', quietHoursEnd: '14:00' }), true)
})

test('wake-word phrase parser detects local trigger cleanly without cloud fallback', () => {
  assert.equal(isLocalWakeWordSupported(), false)
  assert.equal(containsWakePhrase('Hey Max open VS Code'), true)
  assert.equal(extractCommandAfterWakePhrase('Hey Max, open VS Code'), 'open VS Code')
  assert.equal(extractCommandAfterWakePhrase('hey max'), '')
  assert.equal(extractCommandAfterWakePhrase('regular conversation sentence'), null)
})
