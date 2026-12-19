import test from 'node:test'
import assert from 'node:assert/strict'
import { createWebSpeechSession, webSpeechRecognitionConstructor } from '../src/utils/webSpeech.js'

test('Web Speech recognition supports standard and Chromium-prefixed APIs', () => {
  class StandardRecognition {}
  class ChromiumRecognition {}
  assert.equal(webSpeechRecognitionConstructor({ SpeechRecognition: StandardRecognition }), StandardRecognition)
  assert.equal(webSpeechRecognitionConstructor({ webkitSpeechRecognition: ChromiumRecognition }), ChromiumRecognition)
  assert.equal(webSpeechRecognitionConstructor({ SpeechRecognition: StandardRecognition, mymateDesktop: {} }), null)
  assert.equal(webSpeechRecognitionConstructor({ SpeechRecognition: StandardRecognition, navigator: { userAgent: 'Electron/28.0.0' } }), null)
  assert.equal(webSpeechRecognitionConstructor({}), null)
})

test('Web Speech session reports interim text and retains the final fallback transcript', () => {
  let recognition
  class FakeRecognition {
    constructor() { recognition = this }
    start() { this.started = true }
    stop() { this.stopped = true }
    abort() { this.aborted = true }
  }
  const updates = []
  const session = createWebSpeechSession({
    scope: { SpeechRecognition: FakeRecognition, navigator: { language: 'en-IN' } },
    onTranscript: (update) => updates.push(update),
  })

  assert.equal(session.start(), true)
  assert.equal(recognition.lang, 'en-IN')
  recognition.onresult({
    resultIndex: 0,
    results: [
      Object.assign([{ transcript: 'explain this' }], { isFinal: true }),
      Object.assign([{ transcript: 'screenshot' }], { isFinal: false }),
    ],
  })
  assert.equal(updates.at(-1).text, 'explain this screenshot')
  assert.equal(session.transcript(), 'explain this screenshot')
  session.stop()
  assert.equal(recognition.stopped, true)
})
