import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import test from 'node:test'
import assert from 'node:assert/strict'

const desktopRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const read = (relativePath) => fs.readFileSync(path.join(desktopRoot, relativePath), 'utf8')

test('VoicePoweredOrb component defines single AudioContext and WebGL cleanup', () => {
  const orbSource = read('src/components/ui/voice-powered-orb.tsx')
  assert.match(orbSource, /export default function VoicePoweredOrb/)
  assert.match(orbSource, /Renderer/)
  assert.match(orbSource, /Sphere/)
  assert.match(orbSource, /WEBGL_lose_context/)
  assert.match(orbSource, /cancelAnimationFrame/)
  assert.match(orbSource, /audioCtxRef/)
  assert.match(orbSource, /streamRef/)
})

test('VoicePoweredOrb defines responsive Tailwind sizing specs (250px, 320px, 384px)', () => {
  const orbSource = read('src/components/ui/voice-powered-orb.tsx')
  assert.match(orbSource, /w-\[250px\] h-\[250px\]/)
  assert.match(orbSource, /md:w-\[320px\] md:h-\[320px\]/)
  assert.match(orbSource, /lg:w-\[384px\] lg:h-\[384px\]/)
  assert.match(orbSource, /mx-auto/)
})
