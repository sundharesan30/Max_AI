import test from 'node:test'
import assert from 'node:assert/strict'
import { defaultSettings, normalizeSettings } from '../src/utils/validation.js'
import { normalizeThemePreset, THEME_PRESETS } from '../src/utils/themePreferences.js'

test('theme settings default safely to dark Neutral Studio and preserve dark/light choices', () => {
  assert.equal(defaultSettings.theme, 'dark')
  assert.equal(defaultSettings.themePreset, 'neural-dark')
  assert.equal(normalizeSettings({}).theme, 'dark')
  assert.equal(normalizeSettings({ theme: 'light' }).theme, 'light')
  assert.equal(normalizeSettings({ theme: 'dark' }).theme, 'dark')
  assert.equal(normalizeSettings({ theme: 'unknown' }).theme, 'dark')
  assert.equal(normalizeSettings({ themePreset: 'spatial-ui' }).themePreset, 'neural-dark')
  assert.equal(normalizeSettings({ themePreset: 'unknown' }).themePreset, 'neural-dark')
})

test('the Settings theme catalog exposes only the neutral default theme without decorative presets', () => {
  assert.equal(THEME_PRESETS.length, 1)
  assert.equal(THEME_PRESETS[0].id, 'neural-dark')
  assert.equal(normalizeThemePreset('neural-dark'), 'neural-dark')
  assert.equal(normalizeThemePreset('spatial-ui'), 'neural-dark')
  assert.equal(normalizeThemePreset('not-a-theme'), 'neural-dark')
})
