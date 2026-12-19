export function createPetVoiceRequest(id = `pet-voice-${Date.now()}-${Math.random()}`) {
  return Object.freeze({
    id,
    prompt: '',
    attachments: Object.freeze([]),
    speakReply: true,
    walkAndTalk: false,
    startVoice: true,
  })
}
