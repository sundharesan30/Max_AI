const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')

const workspaceRoot = path.join(__dirname, '..', '..')
const packageJson = JSON.parse(fs.readFileSync(path.join(workspaceRoot, 'package.json'), 'utf8'))
const cleanupSource = fs.readFileSync(
  path.join(workspaceRoot, 'scripts', 'reset-mymate-dev.ps1'),
  'utf8',
)

test('npm dev cleans only processes associated with the MAX workspace', () => {
  assert.match(packageJson.scripts.predev, /reset-mymate-dev\.ps1/)
  assert.match(cleanupSource, /\$workspaceNeedle/)
  assert.match(cleanupSource, /\$managedNames = @\('node\.exe', 'electron\.exe'\)/)
  assert.match(cleanupSource, /Contains\(\$workspaceNeedle\)/)
  assert.match(cleanupSource, /Stop-Process -Id \$processId/)
})

test('development cleanup refuses to kill unrelated applications using MAX ports', () => {
  assert.match(cleanupSource, /\$blockedPorts = @\(5000, 5180\)/)
  assert.match(cleanupSource, /Stop-VerifiedPortOwner/)
  assert.match(cleanupSource, /http:\/\/127\.0\.0\.1:5000\/health/)
  assert.match(cleanupSource, /<title>MAX<\/title>/)
  assert.match(cleanupSource, /owned by another application/)
  assert.doesNotMatch(cleanupSource, /taskkill.+\/IM/i)
})
