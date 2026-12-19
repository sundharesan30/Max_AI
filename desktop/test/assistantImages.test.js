import test from 'node:test'
import assert from 'node:assert/strict'
import { attachmentImageSrc, resolveAssistantMediaUrl, trustedAssistantImageUrl } from '../src/utils/assistantImages.js'

test('assistant person photos and verified media URLs accept safe sources and reject untrusted origins', () => {
  assert.equal(
    trustedAssistantImageUrl('https://upload.wikimedia.org/wikipedia/commons/example.jpg'),
    'https://upload.wikimedia.org/wikipedia/commons/example.jpg',
  )
  assert.equal(
    trustedAssistantImageUrl('https://thumb.wikimedia.org/wikipedia/commons/thumb/example.jpg'),
    'https://thumb.wikimedia.org/wikipedia/commons/thumb/example.jpg',
  )
  assert.match(
    trustedAssistantImageUrl('data:image/png;base64,iVBORw0KGgo=') || '',
    /^data:image\/png;base64,/,
  )
  assert.equal(
    resolveAssistantMediaUrl('/api/assistant/media/m1?uid=u1&exp=9&sig=x'),
    'http://127.0.0.1:5000/api/assistant/media/m1?uid=u1&exp=9&sig=x',
  )
  assert.equal(
    attachmentImageSrc({ kind: 'web_image', proxyUrl: '/api/assistant/media/proxy?u=a' }),
    'http://127.0.0.1:5000/api/assistant/media/proxy?u=a',
  )
  assert.equal(trustedAssistantImageUrl('http://upload.wikimedia.org/example.jpg'), null)
  assert.equal(trustedAssistantImageUrl('https://example.com/person.jpg'), null)
  assert.equal(trustedAssistantImageUrl('not a URL'), null)
})
