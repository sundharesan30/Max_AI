import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import {
  SEASON_CATALOG,
  detectSeason,
  generateSeasonParticles,
  normalizeSeasonRegion,
} from '../src/utils/seasonalAtmosphere.js'
import { defaultSettings, normalizeSettings } from '../src/utils/validation.js'

test('detectSeason defaults to India regional calendar and resolves December as Winter', () => {
  assert.equal(defaultSettings.seasonRegion, 'india')
  assert.equal(defaultSettings.seasonalEffectsEnabled, true)
  assert.equal(normalizeSeasonRegion('invalid'), 'india')

  assert.equal(detectSeason(new Date('2026-12-15T12:00:00Z')), 'winter')
  assert.equal(detectSeason(new Date('2026-01-20T12:00:00Z')), 'winter')
  assert.equal(detectSeason(new Date('2026-04-15T12:00:00Z')), 'summer')
  assert.equal(detectSeason(new Date('2026-07-15T12:00:00Z')), 'rainy')
  assert.equal(detectSeason(new Date('2026-10-15T12:00:00Z')), 'spring')

  assert.equal(detectSeason(new Date('2026-07-15T12:00:00Z'), 'southern_hemisphere'), 'winter')
  assert.equal(detectSeason(new Date('2026-07-15T12:00:00Z'), 'northern_hemisphere'), 'summer')
})

test('seasonal settings preserve disable toggle and region choices', () => {
  const disabled = normalizeSettings({ seasonalEffectsEnabled: false, seasonRegion: 'northern_hemisphere' })
  assert.equal(disabled.seasonalEffectsEnabled, false)
  assert.equal(disabled.seasonRegion, 'northern_hemisphere')
  assert.equal(SEASON_CATALOG.winter.label, 'Winter')
})

test('seasonal particle counts remain lightweight and CSS respects reduced motion', async () => {
  assert.ok(generateSeasonParticles('winter').length <= 22)
  assert.ok(generateSeasonParticles('rainy').length <= 20)
  assert.equal(generateSeasonParticles('summer').length, 0)

  const [themesCss, overlaySource] = await Promise.all([
    readFile(new URL('../src/styles/themes.css', import.meta.url), 'utf8'),
    readFile(new URL('../src/components/effects/SeasonalAtmosphere.jsx', import.meta.url), 'utf8'),
  ])
  assert.match(themesCss, /pointer-events:\s*none/)
  assert.match(themesCss, /prefers-reduced-motion:\s*reduce/)
  assert.match(overlaySource, /prefers-reduced-motion:\s*reduce/)
  assert.match(overlaySource, /if \(!enabled\) return null/)
})
