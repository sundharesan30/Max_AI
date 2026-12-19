import test from 'node:test'
import assert from 'node:assert/strict'
import {
  LIVE_VAD_SILENCE_MS,
  MAX_SPOKEN_REPLY_CHARACTERS,
  adaptiveVadThreshold,
  baseRecordingMime,
  boundedVadSilenceMs,
  ensureAudioContextRunning,
  formatVoiceDuration,
  hasUsableVoiceSignal,
  microphoneErrorMessage,
  preferredMicrophoneDevice,
  speechText,
  voiceWaveLevels,
} from '../src/utils/voiceAssistant.js'
import {
  ASSISTANT_VOICES,
  assistantVoiceProfile,
  normalizeAssistantVoice,
  systemVoiceForPlayback,
  systemVoiceForSelection,
} from '../src/utils/voicePreferences.js'

test('voice recordings normalize codec-bearing MIME types', () => {
  assert.equal(baseRecordingMime('audio/webm;codecs=opus'), 'audio/webm')
  assert.equal(baseRecordingMime('audio/ogg; codecs=opus'), 'audio/ogg')
  assert.equal(baseRecordingMime('application/octet-stream'), 'audio/webm')
})

test('spoken replies stay inside the Groq voice input limit', () => {
  const result = speechText(`**Answer:** ${'helpful words '.repeat(40)}`)
  assert.ok(result.length <= MAX_SPOKEN_REPLY_CHARACTERS)
  assert.doesNotMatch(result, /\*/)
})

test('voice UI formats elapsed time and useful microphone errors', () => {
  assert.equal(formatVoiceDuration(65), '1:05')
  assert.match(microphoneErrorMessage({ name: 'NotAllowedError' }), /Windows privacy settings/i)
  assert.match(microphoneErrorMessage({ name: 'NotFoundError' }), /No microphone/i)
})

test('live voice animation produces bounded bars that respond to microphone level', () => {
  const quiet = voiceWaveLevels(0, 13)
  const speaking = voiceWaveLevels(.8, 13)
  assert.equal(quiet.length, 13)
  assert.equal(speaking.length, 13)
  assert.ok(speaking.every((level) => level >= 0 && level <= 1))
  assert.ok(Math.max(...speaking) > Math.max(...quiet))
  assert.ok(speaking[6] > speaking[0])
})

test('voice quality checks reject silence while preserving clear commands', () => {
  assert.equal(hasUsableVoiceSignal({ measured: false }), true)
  assert.equal(hasUsableVoiceSignal({
    measured: true,
    durationMs: 1_200,
    peakLevel: 0.001,
    voicedFrames: 0,
  }), false)
  assert.equal(hasUsableVoiceSignal({
    measured: true,
    durationMs: 1_200,
    peakLevel: 0.04,
    voicedFrames: 20,
  }), true)
})

test('live turn-taking uses a natural pause and keeps custom VAD values safe', () => {
  assert.equal(LIVE_VAD_SILENCE_MS, 1200)
  assert.equal(boundedVadSilenceMs(LIVE_VAD_SILENCE_MS), 1200)
  assert.equal(boundedVadSilenceMs(100), 900)
  assert.equal(boundedVadSilenceMs(9000), 5000)
  assert.equal(boundedVadSilenceMs('invalid', 2800), 2800)
  assert.equal(adaptiveVadThreshold(0.004), 0.012)
  assert.equal(adaptiveVadThreshold(0.02), 0.04)
  assert.equal(adaptiveVadThreshold(0.01, { multiplier: 1.5, minimum: 0.008, maximum: 0.028 }), 0.015)
})

test('automatic microphone selection prefers a real laptop or headset input', () => {
  const devices = [
    { kind: 'audioinput', deviceId: 'stereo', label: 'Stereo Mix (Realtek Audio)' },
    { kind: 'audioinput', deviceId: 'virtual', label: 'CABLE Output (VB-Audio Virtual Cable)' },
    { kind: 'audioinput', deviceId: 'array', label: 'Microphone Array (Realtek Audio)' },
    { kind: 'audioinput', deviceId: 'headset', label: 'Headset Microphone' },
  ]
  assert.equal(preferredMicrophoneDevice(devices)?.deviceId, 'array')
  assert.equal(preferredMicrophoneDevice(devices, 'headset')?.deviceId, 'headset')
  assert.equal(preferredMicrophoneDevice(devices, 'missing'), null)
})

test('voice analysis resumes a suspended Electron audio context before measuring', async () => {
  const context = {
    state: 'suspended',
    resume: async () => { context.state = 'running' },
  }
  assert.equal(await ensureAudioContextRunning(context), true)
  assert.equal(context.state, 'running')

  const blocked = {
    state: 'suspended',
    resume: async () => { throw new Error('blocked') },
  }
  assert.equal(await ensureAudioContextRunning(blocked), false)
})

test('assistant offers the gated MAX custom female voice plus six standard voices', () => {
  assert.equal(ASSISTANT_VOICES.filter((voice) => voice.gender === 'female').length, 4)
  assert.equal(ASSISTANT_VOICES.filter((voice) => voice.gender === 'male').length, 3)
  assert.equal(assistantVoiceProfile('mymate').custom, true)
  assert.equal(assistantVoiceProfile('diana').gender, 'female')
  assert.equal(assistantVoiceProfile('troy').gender, 'male')
  assert.equal(normalizeAssistantVoice('unknown'), 'hannah')
})

test('system fallback preserves the selected voice gender', () => {
  const systemVoices = [
    { name: 'Microsoft David Desktop', voiceURI: 'David', lang: 'en-US' },
    { name: 'Microsoft Zira Desktop', voiceURI: 'Zira', lang: 'en-US' },
    { name: 'Microsoft Irina', voiceURI: 'Irina', lang: 'ru-RU' },
  ]

  assert.equal(systemVoiceForSelection(systemVoices, 'hannah')?.voiceURI, 'Zira')
  assert.equal(systemVoiceForSelection(systemVoices, 'daniel')?.voiceURI, 'David')
  assert.equal(
    systemVoiceForSelection([systemVoices[0]], 'diana'),
    null,
    'a female selection must never silently fall back to a male system voice',
  )
})

test('speech playback still uses a Windows voice when the selected profile is unavailable', () => {
  const fallbackVoice = { name: 'Microsoft David Desktop', voiceURI: 'David', lang: 'en-US', default: true }
  const femaleFallback = { name: 'Microsoft Zira Desktop', voiceURI: 'Zira', lang: 'en-US', default: false }
  assert.equal(systemVoiceForPlayback([fallbackVoice, femaleFallback], 'diana')?.voiceURI, 'Zira')
  assert.equal(systemVoiceForPlayback([fallbackVoice], 'diana'), null)
  assert.equal(systemVoiceForPlayback([], 'hannah'), null)
  assert.equal(systemVoiceForPlayback([femaleFallback], 'mymate'), null)
})
