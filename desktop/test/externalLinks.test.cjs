const test = require('node:test')
const assert = require('node:assert/strict')
const { openExternalUrl, validatedExternalUrl } = require('../electron/externalLinks.cjs')

test('external desktop links allow public HTTPS pages including YouTube', () => {
  assert.equal(
    validatedExternalUrl('https://www.youtube.com/watch?v=abc123'),
    'https://www.youtube.com/watch?v=abc123',
  )
  assert.equal(validatedExternalUrl('https://youtu.be/abc123'), 'https://youtu.be/abc123')
  assert.equal(validatedExternalUrl('https://www.bbc.com/news'), 'https://www.bbc.com/news')
})

test('external desktop links reject dangerous protocols, credentials, and local destinations', () => {
  const blocked = [
    'javascript:alert(1)',
    'file:///C:/Windows/System32/cmd.exe',
    'data:text/html,hello',
    'http://www.youtube.com/watch?v=abc123',
    'https://user:password@example.com/private',
    'https://localhost/admin',
    'https://127.0.0.1:5000/private',
    'https://192.168.1.20/router',
    'https://[::1]/private',
    'https://printer.local/settings',
  ]
  blocked.forEach((url) => assert.equal(validatedExternalUrl(url), null, url))
})

test('external desktop links open only the validated URL through Electron shell', async () => {
  const opened = []
  const result = await openExternalUrl('https://www.youtube.com/watch?v=abc123', {
    openExternal: async (...args) => opened.push(args),
  })
  assert.equal(result, true)
  assert.deepEqual(opened, [[
    'https://www.youtube.com/watch?v=abc123',
    { activate: true, logUsage: false },
  ]])
  await assert.rejects(
    openExternalUrl('javascript:alert(1)', { openExternal: async () => {} }),
    /not allowed/i,
  )
})
