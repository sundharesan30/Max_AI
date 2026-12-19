import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'

const mainSource = await readFile(new URL('../src/main.jsx', import.meta.url), 'utf8')
const globalSource = await readFile(new URL('../src/styles/global.css', import.meta.url), 'utf8')
const layoutSource = await readFile(new URL('../src/styles/layout.css', import.meta.url), 'utf8')
const themeSource = await readFile(new URL('../src/styles/themes.css', import.meta.url), 'utf8')
const mymateCssSource = await readFile(new URL('../src/styles/mymate2.css', import.meta.url), 'utf8')

test('the application-wide theme layer and mymate2 layer are loaded after component styles', () => {
  const componentImport = mainSource.indexOf("import './styles/components.css'")
  const themeImport = mainSource.indexOf("import './styles/themes.css'")
  const mymateImport = mainSource.indexOf("import './styles/mymate2.css'")
  assert.ok(componentImport >= 0)
  assert.ok(themeImport > componentImport)
  assert.ok(mymateImport > themeImport)
})

test('global dark and light palettes plus clean neutral workspace styles are defined', () => {
  assert.match(globalSource, /:root\[data-theme='dark'\]/)
  assert.match(globalSource, /--bg:\s*#000000;/)
  assert.match(globalSource, /--primary:\s*#E50914;/)
  assert.match(globalSource, /:root\[data-theme='light'\]/)
  assert.match(globalSource, /--bg:\s*#ffffff;/)
  assert.match(layoutSource, /\.sidebar/)
  assert.match(mymateCssSource, /\.mymate-chat-shell/)
  assert.match(mymateCssSource, /\.mymate-composer-box/)
  assert.match(mymateCssSource, /\.mymate-proposal-card/)
})

test('neutral default theme preserves clean dark and light selectors without neon presets', () => {
  assert.match(themeSource, /data-theme='dark'\]\[data-theme-preset='neural-dark'/)
  assert.match(themeSource, /data-theme='light'\]\[data-theme-preset='neural-dark'/)
  assert.doesNotMatch(themeSource, /crimson-commander|ember-orbit|obsidian-sapphire/)
})
