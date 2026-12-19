import OpenAI from 'openai'
import { getEnv } from '../config/env.js'
import { ApiError } from '../utils/apiError.js'
import { transcribeAssistantAudio } from './assistantAttachmentService.js'
import { withProviderConcurrency } from './aiRequestManager.js'

const GROQ_BASE_URL = 'https://api.groq.com/openai/v1'
const PROVIDER_LABELS = Object.freeze({ openai: 'OpenAI', groq: 'Groq' })
const VOICE_GENDERS = Object.freeze({
  mymate: 'female',
  autumn: 'female',
  diana: 'female',
  hannah: 'female',
  austin: 'male',
  daniel: 'male',
  troy: 'male',
})
const OPENAI_VOICES = Object.freeze({
  hannah: 'coral',
  autumn: 'marin',
  diana: 'shimmer',
  austin: 'cedar',
  daniel: 'onyx',
  troy: 'echo',
})
const VOICE_RETRY_DELAYS_MS = Object.freeze([350, 900])
const TTS_RATE_LIMIT_COOLDOWN_MS = 120_000
const ttsProviderCooldownUntil = new Map()

export function resetVoiceCooldowns() {
  ttsProviderCooldownUntil.clear()
}

export function getTtsCooldownRemainingMs(provider, now = Date.now()) {
  const until = ttsProviderCooldownUntil.get(provider) || 0
  return until > now ? until - now : 0
}
export const VOICE_COMMAND_TRANSCRIPTION_PROMPT = `MAX voice command. The speaker may use English, Tamil, or Tanglish (Tamil in English letters), or Hindi/South Indian speech.
Preserve the spoken language, Tanglish phonetics, and script without translating.
For silence or unintelligible audio, return empty text; never invent phrases like "Thank you for watching".
Common phrases: Hey Max, MAX, enna panra, saptiya, epdi iruka, simple ah sollu, file open pannu, open my college mail, Gmail, Outlook, open YouTube, play songs, search Google, WhatsApp, Calculator, Notepad, VS Code.
Names: Tamil songs, Leo, Vijay, Anirudh, A. R. Rahman, Ilaiyaraaja, Dhoni, Virat Kohli, CSK, விஜய், அனிருத், தமிழ்.`

export function isLikelySilenceHallucination(value) {
  const normalized = String(value || '')
    .toLowerCase()
    .replace(/[.!?,;:'"()[\]{}<>/\\_-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
  return /^(?:thank you|thanks)(?: very much)? for watching(?: this video)?$/.test(normalized)
    || /^(?:please )?(?:like and )?subscribe(?: to (?:the|my|our) channel)?$/.test(normalized)
    || /^subtitles by .+$/.test(normalized)
    || /^translated by .+$/.test(normalized)
    || /^amara org community$/.test(normalized)
    || /^music$/.test(normalized)
    || /^silence$/.test(normalized)
    || normalized === 'ご視聴ありがとうございました'
}

function voiceClient(env, provider) {
  return new OpenAI({
    apiKey: provider === 'openai' ? env.OPENAI_API_KEY : env.GROQ_API_KEY,
    ...(provider === 'groq' ? { baseURL: GROQ_BASE_URL } : {}),
    timeout: 30_000,
    maxRetries: 0,
  })
}

export function voiceProviderOrder(env) {
  const preferred = env.VOICE_PROVIDER === 'openai' || env.VOICE_PROVIDER === 'groq'
    ? env.VOICE_PROVIDER
    : env.ASSISTANT_PROVIDER === 'openai'
      ? 'openai'
      : 'groq'
  return [preferred, preferred === 'openai' ? 'groq' : 'openai']
    .filter((provider) => provider === 'openai' ? Boolean(env.OPENAI_API_KEY) : Boolean(env.GROQ_API_KEY))
}

export function voiceProviderError(error, operation = 'voice request', provider = 'groq') {
  const status = Number(error?.status || 0)
  const providerLabel = PROVIDER_LABELS[provider] || 'voice'
  if (status === 401 || status === 403) {
    return new ApiError(503, `The ${providerLabel} voice service is not configured correctly`)
  }
  if (status === 429) {
    return new ApiError(429, 'The voice service is busy. Please wait a moment and try again')
  }
  if (status === 413) {
    return new ApiError(413, 'The voice recording is too large')
  }
  return new ApiError(502, `The ${operation} could not be completed`)
}

export async function transcribeVoiceWithClient(audio, env, client, provider = 'groq') {
  try {
    const text = await transcribeAssistantAudio(
      client,
      provider === 'openai' ? env.OPENAI_TRANSCRIPTION_MODEL : env.GROQ_TRANSCRIPTION_MODEL,
      audio,
      { prompt: VOICE_COMMAND_TRANSCRIPTION_PROMPT },
    )
    if (!text || isLikelySilenceHallucination(text)) {
      throw new ApiError(422, 'No clear speech was detected. Check the selected microphone, then speak closer to it and try again')
    }
    return { text }
  } catch (error) {
    if (error instanceof ApiError) throw error
    throw voiceProviderError(error, 'voice transcription', provider)
  }
}

function waitForVoiceRetry(delayMs) {
  return new Promise((resolve) => setTimeout(resolve, delayMs))
}

async function retryRateLimitedVoiceRequest(request, wait = waitForVoiceRetry) {
  let lastError
  for (let attempt = 0; attempt <= VOICE_RETRY_DELAYS_MS.length; attempt += 1) {
    try {
      return await request()
    } catch (error) {
      lastError = error
      if (error?.status !== 429 || attempt === VOICE_RETRY_DELAYS_MS.length) break
      await wait(VOICE_RETRY_DELAYS_MS[attempt])
    }
  }
  throw lastError
}

export function transcribeVoiceWithRetry(audio, env, client, provider = 'groq', wait = waitForVoiceRetry) {
  return retryRateLimitedVoiceRequest(
    () => transcribeVoiceWithClient(audio, env, client, provider),
    wait,
  )
}

export async function transcribeVoice(audio, options = {}) {
  const env = getEnv()
  const providers = voiceProviderOrder(env)
  if (!providers.length) {
    throw new ApiError(503, 'Voice assistance requires a configured OpenAI or Groq API key on the server')
  }
  let lastError
  for (const provider of providers) {
    if (options.signal?.aborted) {
      const err = new Error('Request cancelled')
      err.name = 'AbortError'
      throw err
    }
    try {
      const result = await withProviderConcurrency(
        provider,
        2,
        () => transcribeVoiceWithRetry(audio, env, voiceClient(env, provider), provider),
        options.signal,
      )
      return { ...result, provider }
    } catch (error) {
      if (error?.name === 'AbortError') throw error
      if (error instanceof ApiError && error.status === 422) throw error
      lastError = error
    }
  }
  throw lastError
}

export function resolveVoiceSelection(input, env) {
  const voice = input.voice || env.GROQ_TTS_VOICE
  return { voice, gender: VOICE_GENDERS[voice] }
}

function providerVoiceSelection(input, env, provider) {
  const selected = resolveVoiceSelection(input, env)
  if (selected.voice === 'mymate') {
    if (provider !== 'openai' || !env.OPENAI_CUSTOM_VOICE_ID) {
      throw new ApiError(503, 'The MAX custom female voice has not been activated on this server yet')
    }
    return {
      ...selected,
      providerVoice: { id: env.OPENAI_CUSTOM_VOICE_ID },
    }
  }
  return {
    ...selected,
    providerVoice: provider === 'openai' ? OPENAI_VOICES[selected.voice] : selected.voice,
  }
}

export async function synthesizeVoiceWithClient(input, env, client, provider = 'groq') {
  const selected = providerVoiceSelection(input, env, provider)
  const model = provider === 'openai' ? env.OPENAI_TTS_MODEL : env.GROQ_TTS_MODEL
  const responseFormat = provider === 'openai' ? 'mp3' : 'wav'
  try {
    const response = await client.audio.speech.create({
      model,
      voice: selected.providerVoice,
      input: input.text,
      response_format: responseFormat,
    })
    const buffer = Buffer.from(await response.arrayBuffer())
    if (!buffer.length) throw new ApiError(502, 'The voice response was empty')
    const mimeType = provider === 'openai' ? 'audio/mpeg' : 'audio/wav'
    return {
      audioDataUrl: `data:${mimeType};base64,${buffer.toString('base64')}`,
      mimeType,
      voice: selected.voice,
      gender: selected.gender,
      model,
      provider,
    }
  } catch (error) {
    if (error instanceof ApiError) throw error
    throw voiceProviderError(error, 'voice response', provider)
  }
}

export async function synthesizeVoiceWithRetry(
  input,
  env,
  client,
  provider = 'groq',
  wait = waitForVoiceRetry,
) {
  return retryRateLimitedVoiceRequest(
    () => synthesizeVoiceWithClient(input, env, client, provider),
    wait,
  )
}

export async function synthesizeVoice(input, options = {}) {
  const env = getEnv()
  const wantsCustomVoice = input.voice === 'mymate'
  const providers = wantsCustomVoice
    ? (env.OPENAI_API_KEY && env.OPENAI_CUSTOM_VOICE_ID ? ['openai'] : [])
    : voiceProviderOrder(env)
  if (!providers.length) {
    if (wantsCustomVoice) {
      throw new ApiError(503, 'The MAX custom female voice needs an approved custom voice ID on the server')
    }
    throw new ApiError(503, 'Spoken replies require a configured OpenAI or Groq API key on the server')
  }
  const bypassCooldown = Boolean(options?.bypassCooldown)
  const retryDelays = bypassCooldown ? VOICE_RETRY_DELAYS_MS : [350]
  const customWait = options?.wait || ((ms) => waitForVoiceRetry(ms))
  let lastError
  for (const provider of providers) {
    if (!bypassCooldown && getTtsCooldownRemainingMs(provider) > 0) {
      lastError = new ApiError(429, 'The voice service is busy. Please wait a moment and try again')
      continue
    }
    try {
      const result = await withProviderConcurrency(
        provider,
        2,
        () => retryRateLimitedVoiceRequest(
          () => synthesizeVoiceWithClient(input, env, voiceClient(env, provider), provider),
          retryDelays.length === VOICE_RETRY_DELAYS_MS.length
            ? customWait
            : (ms) => customWait(Math.min(ms, 350)),
        ),
      )
      ttsProviderCooldownUntil.delete(provider)
      return result
    } catch (error) {
      if (Number(error?.status || 0) === 429) {
        ttsProviderCooldownUntil.set(provider, Date.now() + TTS_RATE_LIMIT_COOLDOWN_MS)
      }
      lastError = error
    }
  }
  throw lastError
}
