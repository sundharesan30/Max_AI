import test from 'node:test'
import assert from 'node:assert/strict'
import { resetEnvForTests } from '../src/config/env.js'
import {
  buildSignedImageProxyUrl,
  buildSignedMediaUrl,
  decodeValidatedImageDataUrl,
  detectImageFormat,
  fetchVerifiedRemoteImage,
  hydrateMessageAttachments,
  verifyMediaToken,
} from '../src/services/attachmentStorageService.js'
import {
  detectImageGenerationIntent,
  detectImageSearchIntent,
  searchWebImages,
} from '../src/services/imageSearchService.js'
import { createStudioImage } from '../src/services/imageStudioService.js'

const VALID_PNG_BYTES = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAoAAAAKCAYAAACNMs+9AAAAFUlEQVR42mP8z8BQz0AEYBxVSF+FABJADveWkH6oAAAAAElFTkSuQmCC',
  'base64',
)

test('image binary format validation and signed media tokens enforce integrity and ownership', () => {
  process.env.DATABASE_URL = 'postgresql://postgres:postgres@localhost:5432/mymate_ai'
  process.env.JWT_SECRET = '0123456789abcdef0123456789abcdef0123456789abcdef'
  resetEnvForTests()

  assert.deepEqual(detectImageFormat(VALID_PNG_BYTES), { mimeType: 'image/png', ext: 'png' })
  assert.equal(detectImageFormat(Buffer.from('<html>not an image</html>')), null)

  const decoded = decodeValidatedImageDataUrl(`data:image/png;base64,${VALID_PNG_BYTES.toString('base64')}`)
  assert.equal(decoded.mimeType, 'image/png')
  assert.equal(decoded.buffer.length, VALID_PNG_BYTES.length)

  assert.throws(
    () => decodeValidatedImageDataUrl('data:image/png;base64,aGVsbG8td29ybGQ='),
    /not a valid PNG, JPEG, WEBP, or GIF/i,
  )

  const signedMedia = new URL(`http://127.0.0.1:5000${buildSignedMediaUrl('media123', 'userABC')}`)
  assert.equal(
    verifyMediaToken('media', 'media123:userABC', signedMedia.searchParams.get('exp'), signedMedia.searchParams.get('sig')),
    true,
  )
  assert.equal(
    verifyMediaToken('media', 'media123:otherUser', signedMedia.searchParams.get('exp'), signedMedia.searchParams.get('sig')),
    false,
  )

  const signedProxy = new URL(`http://127.0.0.1:5000${buildSignedImageProxyUrl('https://upload.wikimedia.org/a.jpg')}`)
  assert.equal(
    verifyMediaToken('proxy', 'https://upload.wikimedia.org/a.jpg', signedProxy.searchParams.get('exp'), signedProxy.searchParams.get('sig')),
    true,
  )
  assert.equal(
    verifyMediaToken('proxy', 'https://evil.example/a.jpg', signedProxy.searchParams.get('exp'), signedProxy.searchParams.get('sig')),
    false,
  )
})

test('hydrateMessageAttachments refreshes signed URLs for persisted user, generated, and web images', () => {
  const hydrated = hydrateMessageAttachments([
    { id: 'u1', mediaId: 'm1', kind: 'image', name: 'bike.jpg', mimeType: 'image/jpeg', size: 1234 },
    { id: 'g1', mediaId: 'm2', kind: 'generated_image', name: 'ai.png', mimeType: 'image/png', size: 4567 },
    { id: 'w1', kind: 'web_image', name: 'Dhoni', imageUrl: 'https://example.org/dhoni.jpg', sourceUrl: 'https://example.org' },
  ], 'user_42')

  assert.match(hydrated[0].url, /\/api\/assistant\/media\/m1\?uid=user_42&exp=\d+&sig=/)
  assert.match(hydrated[1].url, /\/api\/assistant\/media\/m2\?uid=user_42&exp=\d+&sig=/)
  assert.match(hydrated[2].proxyUrl, /\/api\/assistant\/media\/proxy\?u=https%3A%2F%2Fexample\.org%2Fdhoni\.jpg&exp=/)
})

test('detectImageSearchIntent vs detectImageGenerationIntent distinguish search from creation without false positives', () => {
  assert.ok(detectImageSearchIntent('Send me adventure bike images.'))
  assert.ok(detectImageSearchIntent('Show me Dhoni photos.'))
  assert.ok(detectImageSearchIntent('Find some modern house designs.'))
  assert.ok(detectImageSearchIntent('Show me different fashion models.'))
  assert.ok(detectImageSearchIntent('Dhoni photos kaattu'))

  assert.equal(detectImageSearchIntent('Show me my pending tasks'), null)
  assert.equal(detectImageSearchIntent('Show me how to write binary search in Java'), null)
  assert.equal(detectImageSearchIntent('explain panni kudu'), null)
  assert.equal(detectImageSearchIntent('What is inside this photo?', { hasImageAttachments: true }), null)

  assert.equal(detectImageSearchIntent('Generate an image of a futuristic bike.'), null)
  assert.equal(detectImageSearchIntent('Design a logo for my brand.'), null)

  assert.ok(detectImageGenerationIntent('Generate an image of a futuristic bike.'))
  assert.ok(detectImageGenerationIntent('Create a cinematic wallpaper.'))
  assert.ok(detectImageGenerationIntent('Design a logo for my brand.'))
  assert.ok(detectImageGenerationIntent('Create an image of a modern house.'))
  assert.equal(detectImageGenerationIntent('Send me adventure bike images.'), null)
})

test('fetchVerifiedRemoteImage blocks private hosts and invalid payloads', async () => {
  await assert.rejects(
    () => fetchVerifiedRemoteImage('http://example.com/a.jpg'),
    /Only HTTPS image URLs/,
  )
  await assert.rejects(
    () => fetchVerifiedRemoteImage('https://127.0.0.1/secret.png'),
    /Disallowed image IP/,
  )
  await assert.rejects(
    () => fetchVerifiedRemoteImage('https://localhost/secret.png'),
    /Disallowed image host/,
  )
})

test('searchWebImages filters broken URLs and keeps verified images with attribution', async () => {
  const paddedPng = Buffer.concat([VALID_PNG_BYTES, Buffer.alloc(600, 0)])
  const mockFetch = async (url) => {
    const raw = String(url)
    if (raw.includes('duckduckgo.com/?')) {
      return { ok: true, text: async () => '<script>vqd="4-test-vqd"</script>' }
    }
    if (raw.includes('duckduckgo.com/i.js')) {
      return {
        ok: true,
        json: async () => ({
          results: [
            { title: 'Broken Link', image: 'https://8.8.8.8/broken.jpg', url: 'https://site.test/broken', width: 800, height: 600 },
            { title: 'Valid Bike', image: 'https://8.8.4.4/bike.png', url: 'https://site.test/bike', width: 900, height: 600 },
          ],
        }),
      }
    }
    if (raw === 'https://8.8.8.8/broken.jpg') {
      return { ok: false, status: 404, headers: new Headers() }
    }
    if (raw === 'https://8.8.4.4/bike.png') {
      return {
        ok: true,
        status: 200,
        headers: new Headers({ 'content-type': 'image/png' }),
        arrayBuffer: async () => paddedPng,
      }
    }
    return { ok: false, status: 404, headers: new Headers() }
  }

  const results = await searchWebImages('adventure bike', { limit: 4, fetchImpl: mockFetch })
  assert.equal(results.length, 1)
  assert.equal(results[0].title, 'Valid Bike')
  assert.equal(results[0].sourceUrl, 'https://site.test/bike')
  assert.match(results[0].proxyUrl, /\/api\/assistant\/media\/proxy\?u=/)
})

test('createStudioImage fails honestly when no image providers are configured', async () => {
  const prevOpenai = process.env.OPENAI_API_KEY
  const prevGemini = process.env.GEMINI_API_KEY
  process.env.NODE_ENV = 'test'
  process.env.OPENAI_API_KEY = ''
  process.env.GEMINI_API_KEY = ''
  resetEnvForTests()
  try {
    await assert.rejects(
      () => createStudioImage({ prompt: 'futuristic bike' }),
      /No image-generation provider API key/,
    )
  } finally {
    if (prevOpenai !== undefined) process.env.OPENAI_API_KEY = prevOpenai
    if (prevGemini !== undefined) process.env.GEMINI_API_KEY = prevGemini
    resetEnvForTests()
  }
})
