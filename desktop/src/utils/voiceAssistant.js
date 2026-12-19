export const MAX_VOICE_RECORDING_SECONDS = 60
export const MAX_SPOKEN_REPLY_CHARACTERS = 600
export const DEFAULT_VAD_SILENCE_MS = 2000
export const LIVE_VAD_SILENCE_MS = 1200
export const MIN_CLEAR_VOICE_LEVEL = 0.002
export const MIN_CLEAR_VOICE_FRAMES = 2

export const VOICE_LIFECYCLE_STATES = Object.freeze({
  IDLE: 'IDLE',
  LISTENING: 'LISTENING',
  SPEECH_DETECTED: 'SPEECH_DETECTED',
  SILENCE_DETECTED: 'SILENCE_DETECTED',
  RECORDING_STOPPED: 'RECORDING_STOPPED',
  TRANSCRIBING: 'TRANSCRIBING',
  AUTO_SUBMITTING: 'AUTO_SUBMITTING',
  AI_RESPONDING: 'AI_RESPONDING',
  ERROR: 'ERROR',
})

const recordingTypes = [
  'audio/webm;codecs=opus',
  'audio/webm',
  'audio/ogg;codecs=opus',
  'audio/ogg',
]

export function selectRecordingMime(MediaRecorderClass = globalThis.MediaRecorder) {
  if (!MediaRecorderClass?.isTypeSupported) return ''
  return recordingTypes.find((type) => MediaRecorderClass.isTypeSupported(type)) || ''
}

export function baseRecordingMime(value = '') {
  const type = value.split(';')[0].trim().toLowerCase()
  return ['audio/webm', 'audio/ogg'].includes(type) ? type : 'audio/webm'
}

export function recordingExtension(mimeType) {
  return mimeType === 'audio/ogg' ? 'ogg' : 'webm'
}

export function formatVoiceDuration(seconds) {
  const bounded = Math.max(0, Math.floor(Number(seconds) || 0))
  return `${Math.floor(bounded / 60)}:${String(bounded % 60).padStart(2, '0')}`
}

export function voiceWaveLevels(level, count = 13) {
  const boundedLevel = Math.max(0, Math.min(1, Number(level) || 0))
  const boundedCount = Math.max(5, Math.min(21, Math.floor(Number(count) || 13)))
  const center = (boundedCount - 1) / 2
  return Array.from({ length: boundedCount }, (_, index) => {
    const distance = Math.abs(index - center) / Math.max(1, center)
    const shape = .42 + ((1 - distance) * .58)
    const variation = .78 + ((index % 3) * .11)
    return Math.min(1, .16 + (boundedLevel * shape * variation))
  })
}

export function hasUsableVoiceSignal({
  measured = false,
  durationMs = 0,
  peakLevel = 0,
  voicedFrames = 0,
} = {}) {
  if (!measured) return true
  return durationMs >= 400
    && peakLevel >= MIN_CLEAR_VOICE_LEVEL
    && voicedFrames >= MIN_CLEAR_VOICE_FRAMES
}

export function boundedVadSilenceMs(value, fallback = DEFAULT_VAD_SILENCE_MS) {
  const milliseconds = Number(value)
  return Number.isFinite(milliseconds)
    ? Math.max(900, Math.min(5000, Math.round(milliseconds)))
    : fallback
}

export function boundedVoiceSpeed(value, fallback = 1) {
  const rate = Number(value)
  return Number.isFinite(rate)
    ? Math.max(0.7, Math.min(1.6, Number(rate.toFixed(2))))
    : fallback
}

export function adaptiveVadThreshold(noiseFloor, {
  multiplier = 2.6,
  minimum = 0.012,
  maximum = 0.04,
} = {}) {
  const measuredFloor = Number.isFinite(Number(noiseFloor)) ? Math.max(0, Number(noiseFloor)) : 0
  return Math.max(minimum, Math.min(maximum, measuredFloor * multiplier))
}

/**
 * Deterministic Voice Activity Detection tracker.
 * Detects speech onset above adaptive background noise, resets the silence timer
 * whenever speech resumes, handles brief natural pauses without cutting off,
 * and signals auto-stop once continuous silence reaches silenceTimeoutMs (default 2000ms).
 */
export function createVadSession({
  silenceTimeoutMs = DEFAULT_VAD_SILENCE_MS,
  minHoldBeforeAutoStopMs = 1000,
  preSpeechTimeoutMs = 12_000,
  startedAt = Date.now(),
} = {}) {
  const targetSilenceMs = boundedVadSilenceMs(silenceTimeoutMs, DEFAULT_VAD_SILENCE_MS)
  let noiseFloor = 0.0025
  let heardSpeech = false
  let lastSpeechAt = startedAt
  let consecutiveSpeechFrames = 0

  return {
    get state() {
      return {
        heardSpeech,
        noiseFloor,
        lastSpeechAt,
        targetSilenceMs,
      }
    },
    evaluateFrame({ rms = 0, peak = 0, now = Date.now(), hasInterimSpeech = false } = {}) {
      const elapsed = Math.max(0, now - startedAt)
      const effectiveLevel = Math.max(Number(rms) || 0, (Number(peak) || 0) * 0.32)
      const speechThreshold = Math.max(
        0.0045,
        adaptiveVadThreshold(noiseFloor, { multiplier: 2.3, minimum: 0.0045, maximum: 0.025 }) + 0.0009,
      )
      const releaseThreshold = adaptiveVadThreshold(noiseFloor, {
        multiplier: 1.55,
        minimum: 0.0032,
        maximum: 0.018,
      })

      if (!heardSpeech) {
        if (elapsed < 180) {
          if (effectiveLevel < 0.025) {
            noiseFloor = Math.max(0.0005, Math.min(0.015, (noiseFloor * 0.65) + (effectiveLevel * 0.35)))
          }
          return { action: 'continue', phase: VOICE_LIFECYCLE_STATES.LISTENING, effectiveLevel, heardSpeech: false }
        }

        if (effectiveLevel >= speechThreshold || hasInterimSpeech) {
          consecutiveSpeechFrames += 1
          if (consecutiveSpeechFrames >= 2 || hasInterimSpeech) {
            heardSpeech = true
            lastSpeechAt = now
            return { action: 'continue', phase: VOICE_LIFECYCLE_STATES.SPEECH_DETECTED, effectiveLevel, heardSpeech: true }
          }
        } else {
          consecutiveSpeechFrames = 0
          if (effectiveLevel < 0.02) {
            // Adapt down faster than up so brief claps don't lock noiseFloor high
            const alpha = effectiveLevel < noiseFloor ? 0.15 : 0.02
            noiseFloor = Math.max(0.0005, Math.min(0.015, (noiseFloor * (1 - alpha)) + (effectiveLevel * alpha)))
          }
        }

        if (preSpeechTimeoutMs > 0 && elapsed >= preSpeechTimeoutMs) {
          return { action: 'stop', reason: 'empty_timeout', phase: VOICE_LIFECYCLE_STATES.RECORDING_STOPPED, effectiveLevel, heardSpeech: false }
        }
        return { action: 'continue', phase: VOICE_LIFECYCLE_STATES.LISTENING, effectiveLevel, heardSpeech: false }
      }

      if (effectiveLevel >= releaseThreshold) {
        lastSpeechAt = now
        return { action: 'continue', phase: VOICE_LIFECYCLE_STATES.SPEECH_DETECTED, effectiveLevel, silenceElapsedMs: 0, heardSpeech: true }
      }

      const silenceElapsedMs = Math.max(0, now - lastSpeechAt)
      if (elapsed > minHoldBeforeAutoStopMs && silenceElapsedMs >= targetSilenceMs) {
        return {
          action: 'stop',
          reason: 'silence_timeout',
          phase: VOICE_LIFECYCLE_STATES.SILENCE_DETECTED,
          effectiveLevel,
          silenceElapsedMs,
          heardSpeech: true,
        }
      }

      const phase = silenceElapsedMs >= 350
        ? VOICE_LIFECYCLE_STATES.SILENCE_DETECTED
        : VOICE_LIFECYCLE_STATES.SPEECH_DETECTED
      return { action: 'continue', phase, effectiveLevel, silenceElapsedMs, heardSpeech: true }
    },
  }
}

export function preferredMicrophoneDevice(devices, selectedDeviceId = '') {
  const inputs = Array.from(devices || [])
    .filter((device) => device?.kind === 'audioinput' && device.deviceId)
  if (selectedDeviceId) {
    return inputs.find((device) => device.deviceId === selectedDeviceId) || null
  }
  const blocked = /\b(?:stereo mix|what u hear|virtual|vb-audio|voicemeeter|cable output|loopback)\b/i
  const physical = inputs.filter((device) => !blocked.test(device.label || ''))
  if (!physical.length) return null
  return physical
    .map((device, index) => {
      const label = String(device.label || '')
      let score = -index
      if (/\b(?:microphone array|internal microphone|built-in microphone)\b/i.test(label)) score += 100
      if (/\b(?:headset|headphone microphone|external microphone)\b/i.test(label)) score += 70
      if (/\bmicrophone\b/i.test(label)) score += 30
      if (device.deviceId === 'default') score -= 10
      if (device.deviceId === 'communications') score -= 12
      return { device, score }
    })
    .sort((left, right) => right.score - left.score)[0]?.device || null
}

export async function ensureAudioContextRunning(context) {
  if (!context) return false
  if (context.state === 'suspended' && typeof context.resume === 'function') {
    try {
      await context.resume()
    } catch {
      return false
    }
  }
  return context.state === 'running'
}

export function speechText(value, limit = MAX_SPOKEN_REPLY_CHARACTERS) {
  const readable = String(value || '')
    .replace(/```[\s\S]*?```/g, ' Code example omitted. ')
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .replace(/\p{Extended_Pictographic}/gu, '')
    .replace(/[`*_#>|]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
  if (readable.length <= limit) return readable
  const candidate = readable.slice(0, Math.max(1, limit - 1))
  const sentenceEnd = Math.max(candidate.lastIndexOf('.'), candidate.lastIndexOf('?'), candidate.lastIndexOf('!'))
  if (sentenceEnd >= Math.min(80, Math.floor(limit / 2))) return candidate.slice(0, sentenceEnd + 1)
  return `${candidate.trimEnd()}…`
}

export function microphoneErrorMessage(error) {
  if (error?.name === 'NotAllowedError' || error?.name === 'SecurityError') {
    return 'Microphone access was denied. Allow microphone access for MAX in Windows privacy settings, then try again.'
  }
  if (error?.name === 'NotFoundError' || error?.name === 'DevicesNotFoundError') {
    return 'No microphone was found. Connect or enable a microphone, then try again.'
  }
  if (error?.name === 'NotReadableError' || error?.name === 'TrackStartError') {
    return 'The microphone is already in use or unavailable. Close the other audio app and try again.'
  }
  if (error?.name === 'OverconstrainedError' || error?.name === 'ConstraintNotSatisfiedError') {
    return 'The selected microphone is no longer available. Choose another microphone in Settings and try again.'
  }
  return error?.message || 'MAX could not start the microphone.'
}
