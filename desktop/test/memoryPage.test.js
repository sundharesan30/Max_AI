import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import test from 'node:test'
import assert from 'node:assert/strict'

const desktopRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const read = (relativePath) => fs.readFileSync(path.join(desktopRoot, relativePath), 'utf8')

test('App.jsx removes standalone Memory page from primary nav and aliases memory cleanly to Settings', () => {
  const app = read('src/App.jsx')
  assert.doesNotMatch(app, /import MemoryPage from/)
  assert.match(app, /memory:\s*'settings'/)
  assert.match(app, /settings:\s*\(/)
})

test('SettingsPage embeds PersonalContextPanel inline for Personal Context controls', () => {
  const settings = read('src/pages/SettingsPage.jsx')
  assert.match(settings, /import PersonalContextPanel from '\.\.\/components\/settings\/PersonalContextPanel\.jsx'/)
  assert.match(settings, /<PersonalContextPanel/)
  assert.match(settings, /memoryEnabled/)
  assert.doesNotMatch(settings, /onNavigate\?\.\('memory'\)/)
})

test('PersonalContextPanel provides full search, add, edit, forget, clear-all, and toggle controls', () => {
  const panel = read('src/components/settings/PersonalContextPanel.jsx')
  assert.match(panel, /memoryEnabled/)
  assert.match(panel, /SearchBar/)
  assert.match(panel, /Clear all/)
  assert.match(panel, /ConfirmDialog/)
  for (const cat of ['PERSONAL', 'WORK', 'GOAL', 'PROJECT', 'ROUTINE', 'TOOL', 'PREFERENCE']) {
    assert.ok(panel.includes(cat), `PersonalContextPanel should include category ${cat}`)
  }
})
