import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'

const overlaySource = await readFile(new URL('../src/components/assistant/VoiceRecordingOverlay.jsx', import.meta.url), 'utf8')
const strandsSource = await readFile(new URL('../src/components/effects/Strands.jsx', import.meta.url), 'utf8')
const assistantSource = await readFile(new URL('../src/pages/AssistantPageCloud.jsx', import.meta.url), 'utf8')

test('shared Assistant voice overlay uses responsive Strands', () => {
  assert.match(assistantSource, /import VoiceRecordingOverlay/)
  assert.match(assistantSource, /<VoiceRecordingOverlay/)
  assert.match(overlaySource, /import Strands from '\.\.\/effects\/Strands\.jsx'/)
  assert.match(overlaySource, /audioLevel \* 2\.4/)
  assert.match(overlaySource, /<Strands[\s\S]*className="dashboard-mic-strands"/)
  assert.match(overlaySource, /'#E50914', '#B20710', '#FF3B45'/)
  assert.doesNotMatch(overlaySource, /VoicePoweredOrb/)
  assert.doesNotMatch(overlaySource, /dashboard-voice-mouth/)
  assert.doesNotMatch(overlaySource, /dashboard-voice-orb-ring/)
})

test('Strands avoids animation for reduced motion and releases its WebGL context', () => {
  assert.match(strandsSource, /prefers-reduced-motion: reduce/)
  assert.match(strandsSource, /resizeObserver\.disconnect\(\)/)
  assert.match(strandsSource, /WEBGL_lose_context/)
})
