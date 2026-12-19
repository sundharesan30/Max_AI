import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import {
  DEFAULT_VAD_SILENCE_MS,
  VOICE_LIFECYCLE_STATES,
  createVadSession,
} from '../src/utils/voiceAssistant.js'

test('VAD accurately detects speech, tolerates brief pauses, ignores background noise, and stops at 2000ms silence', () => {
  assert.equal(DEFAULT_VAD_SILENCE_MS, 2000)

  const session = createVadSession({
    silenceTimeoutMs: DEFAULT_VAD_SILENCE_MS,
    minHoldBeforeAutoStopMs: 1000,
    preSpeechTimeoutMs: 12_000,
    startedAt: 0,
  })

  // 1. Steady background noise (0..500ms) never falsely triggers speech
  for (let t = 50; t <= 500; t += 50) {
    const res = session.evaluateFrame({ rms: 0.0022, peak: 0.004, now: t })
    assert.equal(res.action, 'continue')
    assert.equal(res.heardSpeech, false)
  }

  // 2. Normal laptop-level speech onset (e.g. rms ~0.008) triggers SPEECH_DETECTED cleanly
  let speechStart = session.evaluateFrame({ rms: 0.0085, peak: 0.02, now: 550 })
  speechStart = session.evaluateFrame({ rms: 0.009, peak: 0.024, now: 600 })
  assert.equal(speechStart.heardSpeech, true)
  assert.equal(speechStart.phase, VOICE_LIFECYCLE_STATES.SPEECH_DETECTED)

  // 3. Brief 1100ms pause (< 2000ms) stays recording and resets timer when speech resumes!
  for (let t = 650; t <= 1700; t += 50) {
    const pauseTick = session.evaluateFrame({ rms: 0.0018, peak: 0.003, now: t })
    assert.equal(pauseTick.action, 'continue', `Must not prematurely stop during brief pause at ${t}ms`)
  }
  const resumed = session.evaluateFrame({ rms: 0.011, peak: 0.03, now: 1750 })
  assert.equal(resumed.action, 'continue')
  assert.equal(resumed.phase, VOICE_LIFECYCLE_STATES.SPEECH_DETECTED)
  assert.equal(resumed.silenceElapsedMs, 0)

  // 4. User stops speaking at 1750ms -> continuous silence for 1950ms continues -> 2000ms stops!
  const beforeThreshold = session.evaluateFrame({ rms: 0.0015, peak: 0.002, now: 3700 })
  assert.equal(beforeThreshold.action, 'continue')
  assert.equal(beforeThreshold.phase, VOICE_LIFECYCLE_STATES.SILENCE_DETECTED)

  const atTwoSeconds = session.evaluateFrame({ rms: 0.0015, peak: 0.002, now: 3750 })
  assert.equal(atTwoSeconds.action, 'stop')
  assert.equal(atTwoSeconds.reason, 'silence_timeout')
  assert.equal(atTwoSeconds.heardSpeech, true)
})

test('VAD stops cleanly on empty microphone recording after preSpeechTimeoutMs without speech detection', () => {
  const emptySession = createVadSession({
    silenceTimeoutMs: 2000,
    preSpeechTimeoutMs: 5000,
    startedAt: 0,
  })
  const tickBefore = emptySession.evaluateFrame({ rms: 0.001, peak: 0.002, now: 4000 })
  assert.equal(tickBefore.action, 'continue')
  const tickTimeout = emptySession.evaluateFrame({ rms: 0.001, peak: 0.002, now: 5000 })
  assert.equal(tickTimeout.action, 'stop')
  assert.equal(tickTimeout.reason, 'empty_timeout')
  assert.equal(tickTimeout.heardSpeech, false)
})

test('Assistant UI memoizes chat rows, streams incrementally, and voice hook maintains lifecycle state', async () => {
  const [assistantSrc, hookSrc, overlaySrc] = await Promise.all([
    readFile(new URL('../src/pages/AssistantPageCloud.jsx', import.meta.url), 'utf8'),
    readFile(new URL('../src/hooks/useVoiceAssistant.js', import.meta.url), 'utf8'),
    readFile(new URL('../src/components/assistant/VoiceRecordingOverlay.jsx', import.meta.url), 'utf8'),
  ])

  assert.match(assistantSrc, /const AssistantMessageRow = memo\(/)
  assert.match(assistantSrc, /LOCATION_QUERY_RE\.test/)
  assert.match(assistantSrc, /voiceAssistant\.markAiResponding/)
  assert.match(hookSrc, /createGain\(\)/)
  assert.match(hookSrc, /setInterval\(measure,\s*50\)/)
  assert.match(hookSrc, /VOICE_LIFECYCLE_STATES\.AUTO_SUBMITTING/)
  assert.match(overlaySrc, /Pause detected — submitting shortly/)
})
