import test from 'node:test'
import assert from 'node:assert/strict'
import { createPetVoiceRequest } from '../src/utils/petVoiceRequest.js'

test('pet microphone opens a voice-only Assistant request', () => {
  const request = createPetVoiceRequest('pet-voice-test')

  assert.deepEqual(request, {
    id: 'pet-voice-test',
    prompt: '',
    attachments: [],
    speakReply: true,
    walkAndTalk: false,
    startVoice: true,
  })
  assert.equal(Object.isFrozen(request), true)
  assert.equal(Object.isFrozen(request.attachments), true)
})
