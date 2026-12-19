export const ASSISTANT_VOICES = Object.freeze([
  {
    id: 'mymate',
    name: 'MAX',
    gender: 'female',
    description: 'Your custom warm Tamil voice',
    custom: true,
    systemNames: [],
  },
  {
    id: 'hannah',
    name: 'Hannah',
    gender: 'female',
    description: 'Warm, natural and friendly',
    systemNames: ['zira', 'samantha', 'aria', 'jenny', 'sonia', 'libby'],
  },
  {
    id: 'autumn',
    name: 'Autumn',
    gender: 'female',
    description: 'Calm and clear',
    systemNames: ['aria', 'sonia', 'samantha', 'karen', 'zira', 'susan'],
  },
  {
    id: 'diana',
    name: 'Diana',
    gender: 'female',
    description: 'Bright and confident',
    systemNames: ['jenny', 'libby', 'susan', 'hazel', 'zira', 'natasha'],
  },
  {
    id: 'austin',
    name: 'Austin',
    gender: 'male',
    description: 'Natural and relaxed',
    systemNames: ['guy', 'ryan', 'david', 'mark', 'george', 'alex'],
  },
  {
    id: 'daniel',
    name: 'Daniel',
    gender: 'male',
    description: 'Clear and professional',
    systemNames: ['daniel', 'david', 'mark', 'george', 'christopher', 'james'],
  },
  {
    id: 'troy',
    name: 'Troy',
    gender: 'male',
    description: 'Deep and energetic',
    systemNames: ['guy', 'mark', 'david', 'ryan', 'george', 'daniel'],
  },
])

const voiceById = new Map(ASSISTANT_VOICES.map((voice) => [voice.id, voice]))

export function normalizeAssistantVoice(value) {
  return voiceById.has(value) ? value : 'hannah'
}

export function assistantVoiceProfile(value) {
  return voiceById.get(normalizeAssistantVoice(value))
}

export function systemVoiceForSelection(systemVoices, selectedVoice) {
  const profile = assistantVoiceProfile(selectedVoice)
  const englishVoices = (Array.isArray(systemVoices) ? systemVoices : [])
    .filter((voice) => String(voice?.lang || '').toLowerCase().startsWith('en'))
  return englishVoices.find((voice) => {
    const searchableName = `${voice.name || ''} ${voice.voiceURI || ''}`.toLowerCase()
    return profile.systemNames.some((name) => searchableName.includes(name))
  }) || null
}

export function systemVoiceForPlayback(systemVoices, selectedVoice) {
  const voices = Array.isArray(systemVoices) ? systemVoices : []
  const selectedMatch = systemVoiceForSelection(voices, selectedVoice)
  if (selectedMatch) return selectedMatch
  const profile = assistantVoiceProfile(selectedVoice)
  if (profile.custom) return null
  const sameGenderNames = ASSISTANT_VOICES
    .filter((voice) => voice.gender === profile.gender)
    .flatMap((voice) => voice.systemNames)
  const englishVoices = voices.filter((voice) => String(voice?.lang || '').toLowerCase().startsWith('en'))
  return englishVoices.find((voice) => {
    const searchableName = `${voice.name || ''} ${voice.voiceURI || ''}`.toLowerCase()
    return sameGenderNames.some((name) => searchableName.includes(name))
      || searchableName.includes(profile.gender)
  }) || null
}
