import test from 'node:test'
import assert from 'node:assert/strict'
import { access, readFile, stat } from 'node:fs/promises'
import { createRequire } from 'node:module'

const require = createRequire(import.meta.url)

test('official MAX logo, splash, and Windows red-M icon assets exist', async () => {
  const requiredAssets = [
    '../public/branding/max-logo-original.png',
    '../public/branding/max-logo.png',
    '../public/branding/max-icon-256.png',
    '../public/favicon.png',
    '../public/favicon.ico',
    '../src/assets/max-logo.png',
    '../src/assets/max-icon-256.png',
    '../build/icon.ico',
    '../build/icon.png',
    '../electron/assets/icon.ico',
    '../electron/assets/icon.png',
    '../electron/assets/tray-icon.png',
    '../electron/assets/max-logo.png',
    '../electron/splash.html',
  ]
  for (const rel of requiredAssets) {
    const url = new URL(rel, import.meta.url)
    await access(url)
    const info = await stat(url)
    assert.ok(info.size > 100, `Expected non-empty asset at ${rel}`)
  }
})

test('MAX branding uses MaxLogo, SplashScreen, and red-on-black theme without cyan/purple brand strands', async () => {
  const [sidebarSrc, onboardingSrc, chatSrc, settingsSrc, overlaySrc, windowMgrSrc, pkgSrc, splashSrc] = await Promise.all([
    readFile(new URL('../src/components/layout/Sidebar.jsx', import.meta.url), 'utf8'),
    readFile(new URL('../src/pages/OnboardingPage.jsx', import.meta.url), 'utf8'),
    readFile(new URL('../src/pages/AssistantPageCloud.jsx', import.meta.url), 'utf8'),
    readFile(new URL('../src/pages/SettingsPage.jsx', import.meta.url), 'utf8'),
    readFile(new URL('../src/components/assistant/VoiceRecordingOverlay.jsx', import.meta.url), 'utf8'),
    readFile(new URL('../electron/windowManager.cjs', import.meta.url), 'utf8'),
    readFile(new URL('../package.json', import.meta.url), 'utf8'),
    readFile(new URL('../electron/splash.html', import.meta.url), 'utf8'),
  ])

  assert.match(sidebarSrc, /MaxLogo/)
  assert.match(onboardingSrc, /MaxLogo/)
  assert.match(chatSrc, /MaxLogo/)
  assert.match(settingsSrc, /MaxLogo/)
  assert.match(overlaySrc, /#E50914/)
  assert.doesNotMatch(overlaySrc, /#7C3AED|#06B6D4|#F97316/i)
  assert.match(windowMgrSrc, /backgroundColor:\s*'#000000'/)
  assert.match(windowMgrSrc, /createSplashWindow/)
  assert.match(pkgSrc, /"icon":\s*"build\/icon\.ico"/)
  assert.match(splashSrc, /max-logo\.png/)

  // Verify trayManager module parses cleanly in pure Node context (if electron mocked) or file contains red M palette
  const traySrc = await readFile(new URL('../electron/trayManager.cjs', import.meta.url), 'utf8')
  assert.match(traySrc, /tray-icon\.png/)
  assert.match(traySrc, /229,\s*9,\s*20/)
  void require
})
