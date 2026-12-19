import test from 'node:test'
import assert from 'node:assert/strict'
import { configureTestEnvironment } from '../test-support/setup.js'

configureTestEnvironment()
const {
  isLikelySilenceHallucination,
  resolveVoiceSelection,
  synthesizeVoiceWithClient,
  synthesizeVoiceWithRetry,
  transcribeVoiceWithClient,
  transcribeVoiceWithRetry,
  VOICE_COMMAND_TRANSCRIPTION_PROMPT,
  voiceProviderOrder,
  voiceProviderError,
} = await import('../src/services/voiceService.js')

test('voice provider errors are useful without leaking upstream diagnostics', () => {
  const authentication = voiceProviderError({ status: 401, message: 'secret provider response' })
  assert.equal(authentication.status, 503)
  assert.match(authentication.message, /not configured correctly/i)
  assert.doesNotMatch(authentication.message, /secret provider response/i)

  const limited = voiceProviderError({ status: 429 })
  assert.equal(limited.status, 429)
  assert.match(limited.message, /busy/i)
})

test('female voice selection reaches Groq unchanged', async () => {
  let request
  const client = {
    audio: {
      speech: {
        create: async (payload) => {
          request = payload
          return { arrayBuffer: async () => Uint8Array.from([1, 2, 3]).buffer }
        },
      },
    },
  }
  const env = {
    GROQ_TTS_MODEL: 'canopylabs/orpheus-v1-english',
    GROQ_TTS_VOICE: 'hannah',
  }

  const result = await synthesizeVoiceWithClient(
    { text: 'Testing the selected voice.', voice: 'diana' },
    env,
    client,
  )

  assert.equal(request.voice, 'diana')
  assert.equal(request.model, env.GROQ_TTS_MODEL)
  assert.equal(request.response_format, 'wav')
  assert.equal(result.voice, 'diana')
  assert.equal(result.gender, 'female')
  assert.equal(result.provider, 'groq')
})

test('configured default voice is used only when the request omits a voice', () => {
  const env = { GROQ_TTS_VOICE: 'autumn' }
  assert.deepEqual(resolveVoiceSelection({}, env), { voice: 'autumn', gender: 'female' })
  assert.deepEqual(
    resolveVoiceSelection({ voice: 'troy' }, env),
    { voice: 'troy', gender: 'male' },
  )
})

test('voice provider order follows the configured assistant and only includes usable keys', () => {
  assert.deepEqual(voiceProviderOrder({
    VOICE_PROVIDER: 'auto',
    ASSISTANT_PROVIDER: 'openai',
    OPENAI_API_KEY: 'openai-key',
    GROQ_API_KEY: 'groq-key',
  }), ['openai', 'groq'])
  assert.deepEqual(voiceProviderOrder({
    VOICE_PROVIDER: 'groq',
    ASSISTANT_PROVIDER: 'openai',
    OPENAI_API_KEY: 'openai-key',
    GROQ_API_KEY: '',
  }), ['openai'])
})

test('OpenAI spoken replies map app voice profiles to supported server voices', async () => {
  let request
  const client = {
    audio: {
      speech: {
        create: async (payload) => {
          request = payload
          return { arrayBuffer: async () => Uint8Array.from([4, 5, 6]).buffer }
        },
      },
    },
  }
  const env = {
    GROQ_TTS_VOICE: 'hannah',
    OPENAI_TTS_MODEL: 'gpt-4o-mini-tts',
  }

  const result = await synthesizeVoiceWithClient(
    { text: 'Testing OpenAI speech.', voice: 'daniel' },
    env,
    client,
    'openai',
  )

  assert.equal(request.voice, 'onyx')
  assert.equal(request.model, 'gpt-4o-mini-tts')
  assert.equal(request.response_format, 'mp3')
  assert.equal(result.voice, 'daniel')
  assert.equal(result.mimeType, 'audio/mpeg')
  assert.equal(result.provider, 'openai')
})

test('MAX custom female voice sends only its server-side OpenAI voice ID', async () => {
  let request
  const client = {
    audio: {
      speech: {
        create: async (payload) => {
          request = payload
          return { arrayBuffer: async () => Uint8Array.from([7, 8, 9]).buffer }
        },
      },
    },
  }
  const result = await synthesizeVoiceWithClient(
    { text: 'வணக்கம்! இன்று என்ன படிக்கலாம்?', voice: 'mymate' },
    {
      GROQ_TTS_VOICE: 'hannah',
      OPENAI_TTS_MODEL: 'gpt-4o-mini-tts',
      OPENAI_CUSTOM_VOICE_ID: 'voice_mymate_test',
    },
    client,
    'openai',
  )

  assert.deepEqual(request.voice, { id: 'voice_mymate_test' })
  assert.equal(result.voice, 'mymate')
  assert.equal(result.gender, 'female')
  assert.doesNotMatch(JSON.stringify(result), /voice_mymate_test/)
})

test('MAX custom voice never falls through to an unrelated Groq voice', async () => {
  await assert.rejects(
    synthesizeVoiceWithClient(
      { text: 'Do not substitute another speaker.', voice: 'mymate' },
      { GROQ_TTS_MODEL: 'canopylabs/orpheus-v1-english', GROQ_TTS_VOICE: 'hannah' },
      { audio: { speech: { create: async () => { throw new Error('must not run') } } } },
      'groq',
    ),
    /not been activated/i,
  )
})

test('temporary TTS rate limits receive bounded retries before falling back', async () => {
  let attempts = 0
  const waits = []
  const client = {
    audio: {
      speech: {
        create: async () => {
          attempts += 1
          if (attempts < 3) throw Object.assign(new Error('busy'), { status: 429 })
          return { arrayBuffer: async () => Uint8Array.from([7, 8, 9]).buffer }
        },
      },
    },
  }
  const result = await synthesizeVoiceWithRetry(
    { text: 'Retry this spoken answer.', voice: 'hannah' },
    { GROQ_TTS_MODEL: 'canopylabs/orpheus-v1-english', GROQ_TTS_VOICE: 'hannah' },
    client,
    'groq',
    async (delay) => { waits.push(delay) },
  )

  assert.equal(attempts, 3)
  assert.deepEqual(waits, [350, 900])
  assert.equal(result.provider, 'groq')
})

test('temporary transcription rate limits receive the same bounded retry policy', async () => {
  let attempts = 0
  const waits = []
  const client = {
    audio: {
      transcriptions: {
        create: async () => {
          attempts += 1
          if (attempts < 2) throw Object.assign(new Error('busy'), { status: 429 })
          return 'Explain this lesson'
        },
      },
    },
  }
  const result = await transcribeVoiceWithRetry(
    {
      kind: 'audio',
      name: 'voice.webm',
      mimeType: 'audio/webm',
      size: 3,
      dataUrl: 'data:audio/webm;base64,YWJj',
    },
    { GROQ_TRANSCRIPTION_MODEL: 'whisper-large-v3' },
    client,
    'groq',
    async (delay) => { waits.push(delay) },
  )

  assert.equal(attempts, 2)
  assert.deepEqual(waits, [350])
  assert.equal(result.text, 'Explain this lesson')
})

test('voice commands use high-accuracy multilingual transcription context', async () => {
  let request
  const client = {
    audio: {
      transcriptions: {
        create: async (payload) => {
          request = payload
          return 'Hey Max open YouTube and play Leo songs'
        },
      },
    },
  }
  const audio = {
    kind: 'audio',
    name: 'voice.webm',
    mimeType: 'audio/webm',
    size: 3,
    dataUrl: 'data:audio/webm;base64,YWJj',
  }
  const result = await transcribeVoiceWithClient(
    audio,
    { GROQ_TRANSCRIPTION_MODEL: 'whisper-large-v3' },
    client,
  )
  assert.equal(result.text, 'Hey Max open YouTube and play Leo songs')
  assert.equal(request.model, 'whisper-large-v3')
  assert.equal(request.temperature, 0)
  assert.match(request.prompt, /Tamil, or Tanglish/)
  assert.match(request.prompt, /open my college mail/)
  assert.match(request.prompt, /Thank you for watching/)
  assert.match(request.prompt, /Leo, Vijay, Anirudh/)
  assert.equal(request.prompt, VOICE_COMMAND_TRANSCRIPTION_PROMPT)
})

test('OpenAI voice commands use the configured Whisper model', async () => {
  let request
  const client = {
    audio: {
      transcriptions: {
        create: async (payload) => {
          request = payload
          return { text: 'Explain this screenshot' }
        },
      },
    },
  }
  const audio = {
    kind: 'audio',
    name: 'voice.webm',
    mimeType: 'audio/webm',
    size: 3,
    dataUrl: 'data:audio/webm;base64,YWJj',
  }

  const result = await transcribeVoiceWithClient(
    audio,
    { OPENAI_TRANSCRIPTION_MODEL: 'whisper-1' },
    client,
    'openai',
  )

  assert.equal(result.text, 'Explain this screenshot')
  assert.equal(request.model, 'whisper-1')
})

test('voice transcription rejects common silence hallucinations instead of sending them', async () => {
  assert.equal(isLikelySilenceHallucination('Thank you for watching!'), true)
  assert.equal(isLikelySilenceHallucination('Please subscribe to the channel.'), true)
  assert.equal(isLikelySilenceHallucination('Open my college mail'), false)

  const client = {
    audio: {
      transcriptions: {
        create: async () => 'Thank you for watching!',
      },
    },
  }
  const audio = {
    kind: 'audio',
    name: 'silent.webm',
    mimeType: 'audio/webm',
    size: 3,
    dataUrl: 'data:audio/webm;base64,YWJj',
  }
  await assert.rejects(
    transcribeVoiceWithClient(audio, { GROQ_TRANSCRIPTION_MODEL: 'whisper-large-v3' }, client),
    /No clear speech/i,
  )
})
