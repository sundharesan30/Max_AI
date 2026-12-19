import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { DEFAULT_VAD_SILENCE_MS, boundedVadSilenceMs } from '../src/utils/voiceAssistant.js'

test('default microphone silence threshold targets 2000ms for natural end-of-speech submission', () => {
  assert.equal(DEFAULT_VAD_SILENCE_MS, 2000)
  assert.equal(boundedVadSilenceMs(DEFAULT_VAD_SILENCE_MS), 2000)
})

test('shared voice hook prevents overlapping sessions, handles device disconnect, and aborts in-flight transcription', async () => {
  const [hookSource, assistantSource, settingsSource] = await Promise.all([
    readFile(new URL('../src/hooks/useVoiceAssistant.js', import.meta.url), 'utf8'),
    readFile(new URL('../src/pages/AssistantPageCloud.jsx', import.meta.url), 'utf8'),
    readFile(new URL('../src/pages/SettingsPage.jsx', import.meta.url), 'utf8'),
  ])

  assert.match(hookSource, /silenceTimeoutMs\s*=\s*DEFAULT_VAD_SILENCE_MS/)
  assert.match(hookSource, /\['requesting', 'recording', 'transcribing'\]\.includes\(recordingStateRef\.current\)/)
  assert.match(hookSource, /submittedTranscriptRef\.current/)
  assert.match(hookSource, /transcribeAbortRef\.current\?\.abort\(\)/)
  assert.match(hookSource, /microphoneTrack\.onended\s*=/)
  assert.match(hookSource, /assistantApi\.transcribe\(audio,\s*\{\s*signal:\s*controller\.signal\s*\}\)/)

  // All remaining voice controls share useVoiceAssistant cleanly
  assert.match(assistantSource, /voiceAssistant\.clearStatus\(\)/)
  assert.match(assistantSource, /useVoiceAssistant\(/)
  assert.match(settingsSource, /useVoiceAssistant\(/)
})
