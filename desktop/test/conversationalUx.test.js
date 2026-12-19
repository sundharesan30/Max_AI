import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { boundedVoiceSpeed, speechText } from '../src/utils/voiceAssistant.js'
import { normalizeSettings } from '../src/utils/validation.js'

test('speechText strips emoji pictographs for clean TTS playback while keeping Tanglish and Tamil scripts', () => {
  const mixedCasual = 'Un kooda pesitu iruken! 😂🚀 Let’s tackle `src/app.js` today.'
  const spoken = speechText(mixedCasual)
  assert.doesNotMatch(spoken, /😂|🚀|`/)
  assert.match(spoken, /Un kooda pesitu iruken/)

  const tamilText = 'வணக்கம்! 😄 இன்று என்ன திட்டம்?'
  assert.equal(speechText(tamilText), 'வணக்கம்! இன்று என்ன திட்டம்?')
})

test('voice speed preferences normalize and bound cleanly between 0.7 and 1.6', () => {
  assert.equal(boundedVoiceSpeed(1.15), 1.15)
  assert.equal(boundedVoiceSpeed(0.2), 0.7)
  assert.equal(boundedVoiceSpeed(3.5), 1.6)
  assert.equal(normalizeSettings({ voiceSpeed: 1.3 }).voiceSpeed, 1.3)
  assert.equal(normalizeSettings({}).voiceSpeed, 1)
})

test('AssistantPageCloud streams responses without exposing internal step-tracking banners on chat turns', async () => {
  const [assistantSource, apiSource, settingsSource, voiceHookSource] = await Promise.all([
    readFile(new URL('../src/pages/AssistantPageCloud.jsx', import.meta.url), 'utf8'),
    readFile(new URL('../src/services/assistantApi.js', import.meta.url), 'utf8'),
    readFile(new URL('../src/pages/SettingsPage.jsx', import.meta.url), 'utf8'),
    readFile(new URL('../src/hooks/useVoiceAssistant.js', import.meta.url), 'utf8'),
  ])

  assert.match(apiSource, /\/assistant\/message\/stream/)
  assert.match(assistantSource, /assistantApi\.stream/)
  assert.match(assistantSource, /message\.orchestration\?\.visibleToUser/)
  assert.doesNotMatch(assistantSource, /Preparing a fast answer/)
  assert.match(settingsSource, /Speaking speed/)
  assert.match(voiceHookSource, /playbackRate/)
  assert.match(voiceHookSource, /utterance\.rate = safeVoiceSpeed/)
})
