const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')

const mainSource = fs.readFileSync(path.join(__dirname, '..', 'electron', 'main.cjs'), 'utf8')
const windowSource = fs.readFileSync(path.join(__dirname, '..', 'electron', 'windowManager.cjs'), 'utf8')

test('development Electron isolates transient session data and avoids GPU startup crashes', () => {
  assert.match(mainSource, /if \(!app\.isPackaged\)/)
  assert.match(mainSource, /app\.disableHardwareAcceleration\(\)/)
  assert.match(mainSource, /app\.commandLine\.appendSwitch\('in-process-gpu'\)/)
  assert.match(mainSource, /app\.commandLine\.appendSwitch\('disable-gpu'\)/)
  assert.match(mainSource, /app\.commandLine\.appendSwitch\('disable-gpu-shader-disk-cache'\)/)
  assert.match(mainSource, /app\.setPath\('userData', developmentDataPath\)/)
  assert.match(mainSource, /app\.setPath\('sessionData', developmentDataPath\)/)
})

test('the main MyMate window is visible even when ready-to-show is not emitted', () => {
  assert.match(windowSource, /show:\s*true/)
  assert.match(windowSource, /webContents\.once\('did-finish-load'/)
  assert.match(windowSource, /window\.show\(\)[\s\S]*window\.focus\(\)/)
  assert.doesNotMatch(windowSource, /show:\s*false/)
})

test('development renderer startup retries a bounded number of transient failures', () => {
  assert.match(windowSource, /const loadRenderer = \(attempt = 0\)/)
  assert.match(windowSource, /isDevelopment && attempt < 4/)
  assert.match(windowSource, /setTimeout\(\(\) => loadRenderer\(attempt \+ 1\), 500\)/)
})
