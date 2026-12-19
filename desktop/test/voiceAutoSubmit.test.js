import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'

const assistantSource = await readFile(new URL('../src/pages/AssistantPageCloud.jsx', import.meta.url), 'utf8')
const hookSource = await readFile(new URL('../src/hooks/useVoiceAssistant.js', import.meta.url), 'utf8')
const settingsSource = await readFile(new URL('../src/pages/SettingsPage.jsx', import.meta.url), 'utf8')

test('clear Assistant voice transcripts are queued for automatic submission', () => {
  assert.match(
    assistantSource,
    /const handleVoiceTranscript = useCallback\(\(text\) => \{[\s\S]*setPendingVoiceRequest\(text\)/,
  )
  assert.doesNotMatch(
    assistantSource,
    /handleVoiceTranscript[\s\S]*?if \(settings\.autoSendVoiceRequests\)/,
  )
  assert.match(
    assistantSource,
    /if \(!pendingVoiceRequest \|\| voiceBusy\) return[\s\S]*run\(request, \{ speakReply: true \}\)/,
  )
})

test('minimal welcome screen omits starter cards and shows microphone status cleanly', () => {
  assert.match(assistantSource, /const voiceStatusVisible = voiceAssistant\.state !== 'idle' \|\| Boolean\(voiceAssistant\.error\)/)
  assert.match(assistantSource, /<section className="mymate-welcome">/)
  assert.doesNotMatch(assistantSource, /mymate-starter-grid/)
  assert.match(assistantSource, /voiceStatusVisible && \(\s*<VoiceRecordingOverlay/)
})

test('voice recording stops after speech followed by silence and rejects unclear audio', () => {
  assert.match(
    hookSource,
    /autoStopOnSilence[\s\S]*heardSpeech[\s\S]*now - startedAt > 1000[\s\S]*boundedVadSilenceMs\(silenceTimeoutMs\)[\s\S]*stopRecording\(\)/,
  )
  assert.match(hookSource, /if \(!hasUsableVoiceSignal\(recordingQualityRef\.current\) && !browserTranscript\)/)
  assert.match(hookSource, /createWebSpeechSession/)
  assert.match(hookSource, /fallbackTranscript/)
  assert.match(
    hookSource,
    /if \(browserTranscript\) \{[\s\S]*setInterimTranscript\(browserTranscript\)[\s\S]*onTranscript\(browserTranscript\)[\s\S]*setState\('ready'\)/,
  )
  assert.match(settingsSource, /Automatic voice submission[\s\S]*Always on/)
})

test('Settings voice testing uses the resilient shared playback pipeline', () => {
  assert.match(settingsSource, /useVoiceAssistant\(\{/)
  assert.match(settingsSource, /voicePreview\.unlockAudioOutput\(\)/)
  assert.match(settingsSource, /voicePreview\.speak\(/)
  assert.match(settingsSource, /Stop voice test/)
})

test('walk and talk restarts listening after a spoken Assistant reply', () => {
  assert.match(assistantSource, /walkAndTalkEnabled/)
  assert.match(assistantSource, /onSpeakingEnd: handleSpeakingEnd/)
  assert.match(assistantSource, /setTimeout\(\(\) => \{[\s\S]*voiceAssistant\.startRecording\(\)/)
})
