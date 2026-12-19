import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'

const componentSource = await readFile(new URL('../src/components/spoken/LiveAudioOrb.jsx', import.meta.url), 'utf8')
const stylesSource = await readFile(new URL('../src/components/spoken/LiveAudioOrb.css', import.meta.url), 'utf8')

test('live audio orb exposes liquid listening, processing, and speaking visuals', () => {
  assert.match(componentSource, /voiceWaveLevels\(visualLevel, 19\)/)
  assert.match(componentSource, /--live-audio-level/)
  assert.match(componentSource, /live-orb-ripple/)
  assert.match(componentSource, /live-orb-spectrum/)
  assert.match(componentSource, /live-orb-orbit/)
  assert.match(componentSource, /live-orb-liquid liquid-one/)
  assert.match(componentSource, /live-orb-input-meter/)
  assert.match(componentSource, /live-orb-wave/)
  assert.match(stylesSource, /#ffd700/i)
  assert.match(stylesSource, /@keyframes live-orb-ripple/)
  assert.match(stylesSource, /@keyframes live-orb-turn/)
  assert.match(stylesSource, /@keyframes live-orb-liquid-drift/)
  assert.match(stylesSource, /@keyframes live-orb-idle-meter/)
  assert.match(stylesSource, /@keyframes live-orb-spectrum-talk/)
  assert.match(stylesSource, /@keyframes live-orb-bar/)
  assert.match(componentSource, /error:\s*'Audio needs attention'/)
  assert.match(stylesSource, /\.live-orb-shell\.error/)
})

test('live audio orb respects reduced-motion preferences', () => {
  assert.match(stylesSource, /@media \(prefers-reduced-motion: reduce\)/)
})
