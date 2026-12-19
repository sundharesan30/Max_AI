import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { readFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { isLocalWakeWordSupported } from '../src/utils/wakeWord.js'

const require = createRequire(import.meta.url)
const { resolveInstalledApplication } = require('../electron/universalLauncher.cjs')
const { createBackgroundRunner } = require('../electron/backgroundRunner.cjs')

test('universalLauncher matches minor typos in installed Windows applications while keeping shells blocked', () => {
  const installed = [
    { name: 'Spotify', normalizedName: 'spotify', executablePath: 'C:\\Apps\\Spotify.exe' },
    { name: 'Visual Studio Code', normalizedName: 'visual studio code', executablePath: 'C:\\Apps\\Code.exe' },
    { name: 'WhatsApp', normalizedName: 'whatsapp', executablePath: 'C:\\Apps\\WhatsApp.exe' },
  ]
  assert.equal(resolveInstalledApplication('Spotfy', installed)?.name, 'Spotify')
  assert.equal(resolveInstalledApplication('Whatsap', installed)?.name, 'WhatsApp')
  assert.equal(resolveInstalledApplication('Visual Studeo Code', installed)?.name, 'Visual Studio Code')
  assert.equal(resolveInstalledApplication('powershell', installed), null)
  assert.equal(resolveInstalledApplication('pwershell', [
    { name: 'Windows PowerShell', normalizedName: 'windows powershell', executablePath: 'powershell.exe' },
  ]), null)
})

test('wakeWord detection stays disabled inside Electron runtimes and reports true only in capable browsers', () => {
  assert.equal(isLocalWakeWordSupported({
    window: { webkitSpeechRecognition: function () {} },
    navigator: { userAgent: 'Mozilla/5.0 MAX Electron/43.1.1' },
  }), false)
  assert.equal(isLocalWakeWordSupported({
    window: { webkitSpeechRecognition: function () {} },
    navigator: { userAgent: 'Mozilla/5.0 Chrome/130.0.0.0' },
  }), true)
})

test('backgroundRunner exposes shortcutRegistered accurately when OS hotkey conflicts occur', () => {
  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'mymate-p0-shortcut-'))
  try {
    const runner = createBackgroundRunner({
      stateDir: tempDir,
      applyShortcut: (shortcut) => shortcut !== 'Alt+Space',
    })
    const initial = runner.load()
    assert.equal(initial.shortcutRegistered, false)
    assert.equal(runner.getStatus().shortcutRegistered, false)

    const updated = runner.updateConfig({ globalShortcut: 'CommandOrControl+Shift+Space' })
    assert.equal(updated.shortcutRegistered, true)
    assert.equal(runner.getStatus().shortcutRegistered, true)
  } finally {
    fs.rmSync(tempDir, { recursive: true, force: true })
  }
})

test('Topbar uses non-error indicator for checking/connected states and voice hook implements 429 cooldown', async () => {
  const [layoutCss, topbarSrc, voiceHookSrc] = await Promise.all([
    readFile(new URL('../src/styles/layout.css', import.meta.url), 'utf8'),
    readFile(new URL('../src/components/layout/Topbar.jsx', import.meta.url), 'utf8'),
    readFile(new URL('../src/hooks/useVoiceAssistant.js', import.meta.url), 'utf8'),
  ])

  assert.doesNotMatch(layoutCss, /\.topbar-status-dot\.checking\s*\{\s*background:\s*var\(--(?:primary|danger)\)/)
  assert.match(topbarSrc, /connectionTone/)
  assert.match(voiceHookSrc, /cloudTtsCooldownUntilRef/)
  assert.match(voiceHookSrc, /CLOUD_TTS_COOLDOWN_MS/)
})
