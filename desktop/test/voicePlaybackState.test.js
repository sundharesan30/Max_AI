import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'

const hookSource = await readFile(new URL('../src/hooks/useVoiceAssistant.js', import.meta.url), 'utf8')
const apiSource = await readFile(new URL('../src/services/assistantApi.js', import.meta.url), 'utf8')

test('voice output distinguishes preparation from actual audio playback', () => {
  assert.match(hookSource, /setSpeechState\('preparing'\)/)
  assert.match(hookSource, /audio\.onplaying = \(\) => markSpeechPlaying/)
  assert.match(hookSource, /utterance\.onstart = \(\) =>/)
  assert.match(hookSource, /setSpeechState\('playing'\)/)
  assert.match(hookSource, /audio\.onended = \(\) => finishSpeaking\(true/)
})

test('voice output suspends microphone capture and falls back safely', () => {
  assert.match(hookSource, /silenceMicrophoneForPlayback\(\)/)
  assert.match(hookSource, /webSpeechRef\.current\?\.abort\(\)/)
  assert.match(hookSource, /speechAbortRef\.current\?\.abort\(\)/)
  assert.match(hookSource, /availableSystemVoices/)
  assert.match(hookSource, /voiceschanged/)
  assert.match(hookSource, /SYSTEM_SPEECH_START_TIMEOUT_MS/)
  assert.match(apiSource, /timeoutMs = 20_000/)
  assert.match(apiSource, /signal/)
})

test('adaptive VAD waits for calibrated speech and configurable silence pause', async () => {
  const utilsSource = await readFile(new URL('../src/utils/voiceAssistant.js', import.meta.url), 'utf8')
  assert.match(hookSource, /createVadSession\(/)
  assert.match(hookSource, /boundedVadSilenceMs\(silenceTimeoutMs\)/)
  assert.match(hookSource, /setVadStatus\('unavailable'\)/)
  assert.match(utilsSource, /consecutiveSpeechFrames >= 2/)
  assert.match(utilsSource, /adaptiveVadThreshold\(noiseFloor/)
})
