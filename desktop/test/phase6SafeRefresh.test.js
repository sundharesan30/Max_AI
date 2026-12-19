import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'

test('Electron intercepts Ctrl+R and F5 for controlled state-preserving safe refresh', async () => {
  const [windowSource, preloadSource] = await Promise.all([
    readFile(new URL('../electron/windowManager.cjs', import.meta.url), 'utf8'),
    readFile(new URL('../electron/preload.cjs', import.meta.url), 'utf8'),
  ])

  assert.match(windowSource, /before-input-event/)
  assert.match(windowSource, /event\.preventDefault\(\)/)
  assert.match(windowSource, /app:safe-refresh-requested/)
  assert.match(preloadSource, /onSafeRefreshRequested/)
})

test('App and Topbar implement non-destructive refresh with duplicate prevention and model catalog reload', async () => {
  const [appSource, topbarSource, assistantSource] = await Promise.all([
    readFile(new URL('../src/App.jsx', import.meta.url), 'utf8'),
    readFile(new URL('../src/components/layout/Topbar.jsx', import.meta.url), 'utf8'),
    readFile(new URL('../src/pages/AssistantPageCloud.jsx', import.meta.url), 'utf8'),
  ])

  assert.match(topbarSource, /aria-label="Refresh MAX"/)
  assert.match(topbarSource, /disabled=\{refreshing\}/)
  assert.match(appSource, /refreshInFlightRef\.current/)
  assert.match(appSource, /refreshModels:\s*true/)
  assert.match(appSource, /onSafeRefreshRequested/)
  assert.match(appSource, /addEventListener\('keydown'/)
  assert.match(assistantSource, /lastRefreshTokenRef/)
  // Ensure safe refresh does not clear unsaved composer input
  assert.doesNotMatch(assistantSource, /refreshToken[\s\S]{0,400}setInput\(''\)/)
})
