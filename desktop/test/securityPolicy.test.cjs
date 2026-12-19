const test = require('node:test')
const assert = require('node:assert/strict')
const { buildContentSecurityPolicy } = require('../electron/securityPolicy.cjs')

test('development CSP permits only the inline bootstrap required by Vite', () => {
  const policy = buildContentSecurityPolicy({
    isPackaged: false,
    allowedApiOrigin: 'http://127.0.0.1:5000',
  })
  assert.match(policy, /script-src 'self' 'unsafe-inline'/)
  assert.match(policy, /ws:\/\/127\.0\.0\.1:5180/)
  assert.match(policy, /media-src 'self' data: blob:/)
  assert.match(policy, /img-src 'self' data: https:\/\/upload\.wikimedia\.org/)
  assert.doesNotMatch(policy, /'unsafe-eval'/)
})

test('packaged CSP keeps scripts strict and excludes development servers', () => {
  const policy = buildContentSecurityPolicy({
    isPackaged: true,
    allowedApiOrigin: 'https://api.example.com',
  })
  assert.match(policy, /script-src 'self';/)
  assert.doesNotMatch(policy, /script-src[^;]*'unsafe-inline'/)
  assert.doesNotMatch(policy, /127\.0\.0\.1:5180/)
})
