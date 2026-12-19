import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { createRequire } from 'node:module'

const require = createRequire(import.meta.url)
const { inspectRunningWindows } = require('../electron/universalLauncher.cjs')

test('inspectRunningWindows parses visible PowerShell process list safely', async () => {
  const mockExecFile = (_bin, _args, _opts, cb) => {
    cb(null, JSON.stringify([
      { ProcessName: 'Code', Id: 1234, MainWindowTitle: 'myassisstance - Visual Studio Code' },
      { ProcessName: 'electron', Id: 5678, MainWindowTitle: 'MAX' },
    ]))
  }
  const windows = await inspectRunningWindows({ execFileImpl: mockExecFile })
  assert.equal(windows.length, 2)
  assert.equal(windows[1].processName, 'electron')
  assert.equal(windows[1].title, 'MAX')
})

test('P4 ConnectedAppsPage, SettingsPage diagnostics, and AssistantPageCloud pause/resume controls are wired', async () => {
  const connectorsSrc = await readFile(new URL('../src/pages/ConnectedAppsPage.jsx', import.meta.url), 'utf8')
  const settingsSrc = await readFile(new URL('../src/pages/SettingsPage.jsx', import.meta.url), 'utf8')
  const chatSrc = await readFile(new URL('../src/pages/AssistantPageCloud.jsx', import.meta.url), 'utf8')
  const preloadSrc = await readFile(new URL('../electron/preload.cjs', import.meta.url), 'utf8')

  assert.match(connectorsSrc, /OAuth Setup Requirements/)
  assert.match(connectorsSrc, /Needs Reconnect/)
  assert.match(settingsSrc, /Run diagnostics/)
  assert.match(settingsSrc, /inspectVisibleWindows/)
  assert.match(chatSrc, /pauseAgentWorkflow/)
  assert.match(chatSrc, /handleResumePausedAgent/)
  assert.match(chatSrc, /Workflow Paused/)
  assert.match(preloadSrc, /inspectVisibleWindows/)
  assert.match(preloadSrc, /onRuntimeWarning/)
})
