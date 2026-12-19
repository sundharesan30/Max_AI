import test from 'node:test'
import assert from 'node:assert/strict'
import { trustedExternalWebUrl } from '../src/utils/externalLinks.js'

test('assistant links expose only public HTTPS destinations to the renderer', () => {
  assert.equal(
    trustedExternalWebUrl('https://www.youtube.com/watch?v=abc123'),
    'https://www.youtube.com/watch?v=abc123',
  )
  assert.equal(trustedExternalWebUrl('https://youtu.be/abc123'), 'https://youtu.be/abc123')
  assert.equal(trustedExternalWebUrl('http://example.com'), null)
  assert.equal(trustedExternalWebUrl('https://localhost:5000'), null)
  assert.equal(trustedExternalWebUrl('https://127.0.0.1/private'), null)
  assert.equal(trustedExternalWebUrl('https://[::1]/private'), null)
  assert.equal(trustedExternalWebUrl('https://user:secret@example.com'), null)
  assert.equal(trustedExternalWebUrl('javascript:alert(1)'), null)
})
