import { useCallback, useEffect, useRef, useState } from 'react'
import { assistantApi } from '../services/assistantApi.js'
import { getDesktopMicrophoneAccess } from '../services/desktopService.js'
import { prepareAssistantAttachment } from '../utils/assistantAttachments.js'
import {
  DEFAULT_VAD_SILENCE_MS,
  MAX_VOICE_RECORDING_SECONDS,
  MIN_CLEAR_VOICE_LEVEL,
  VOICE_LIFECYCLE_STATES,
  baseRecordingMime,
  boundedVadSilenceMs,
  boundedVoiceSpeed,
  createVadSession,
  ensureAudioContextRunning,
  microphoneErrorMessage,
  hasUsableVoiceSignal,
  preferredMicrophoneDevice,
  recordingExtension,
  selectRecordingMime,
  speechText,
} from '../utils/voiceAssistant.js'
import { assistantVoiceProfile, systemVoiceForPlayback } from '../utils/voicePreferences.js'
import { createWebSpeechSession } from '../utils/webSpeech.js'

const TTS_PREPARE_TIMEOUT_MS = 5_000
const CLOUD_TTS_COOLDOWN_MS = 120_000
const SYSTEM_SPEECH_START_TIMEOUT_MS = 4_000
const SILENT_WAV_DATA_URL = 'data:audio/wav;base64,UklGRiQAAABXQVZFZm10IBAAAAABAAEAQB8AAEAfAAABAAgAZGF0YQAAAAA='

function boundedOutputVolume(value) {
  const volume = Number(value)
  return Number.isFinite(volume) ? Math.min(1, Math.max(.2, volume)) : .86
}

async function availableSystemVoices(speechSynthesis) {
  const immediate = speechSynthesis.getVoices?.() || []
  if (immediate.length) return immediate
  return new Promise((resolve) => {
    let settled = false
    const finish = () => {
      if (settled) return
      settled = true
      clearTimeout(timeout)
      speechSynthesis.removeEventListener?.('voiceschanged', finish)
      resolve(speechSynthesis.getVoices?.() || [])
    }
    const timeout = setTimeout(finish, 700)
    speechSynthesis.addEventListener?.('voiceschanged', finish, { once: true })
    // Chromium sometimes populates voices only after a second explicit read.
    setTimeout(() => {
      if ((speechSynthesis.getVoices?.() || []).length) finish()
    }, 120)
  })
}

export function useVoiceAssistant({
  online,
  voice,
  voiceRepliesEnabled,
  voiceSpeed = 1,
  outputVolume = .86,
  microphoneDeviceId = '',
  autoStopOnSilence = true,
  silenceTimeoutMs = DEFAULT_VAD_SILENCE_MS,
  onTranscript,
  onSpeakingEnd,
}) {
  const safeOutputVolume = boundedOutputVolume(outputVolume)
  const safeVoiceSpeed = boundedVoiceSpeed(voiceSpeed)
  const [state, setState] = useState('idle')
  const [error, setError] = useState('')
  const [elapsedSeconds, setElapsedSeconds] = useState(0)
  const [audioLevel, setAudioLevel] = useState(0)
  const [permissionBlocked, setPermissionBlocked] = useState(false)
  const [microphoneLabel, setMicrophoneLabel] = useState('')
  const [speakingId, setSpeakingId] = useState(null)
  const [speechMessageId, setSpeechMessageId] = useState(null)
  const [speechState, setSpeechState] = useState('idle')
  const [speechError, setSpeechError] = useState('')
  const [speechProvider, setSpeechProvider] = useState('')
  const [vadStatus, setVadStatus] = useState('idle')
  const [lifecycle, setLifecycle] = useState(VOICE_LIFECYCLE_STATES.IDLE)
  const [interimTranscript, setInterimTranscript] = useState('')
  const recorderRef = useRef(null)
  const streamRef = useRef(null)
  const chunksRef = useRef([])
  const discardRef = useRef(false)
  const submittedTranscriptRef = useRef(false)
  const recordingStateRef = useRef('idle')
  const transcribeAbortRef = useRef(null)
  const timerRef = useRef(null)
  const timeoutRef = useRef(null)
  const vadIntervalRef = useRef(null)
  const audioContextRef = useRef(null)
  const audioRef = useRef(null)
  const speakingIdRef = useRef(null)
  const pendingSpeechIdRef = useRef(null)
  const speechStateRef = useRef('idle')
  const speechGenerationRef = useRef(0)
  const speechAbortRef = useRef(null)
  const cloudTtsCooldownUntilRef = useRef(0)
  const recordingGenerationRef = useRef(0)
  const webSpeechRef = useRef(null)
  const webSpeechTranscriptRef = useRef('')
  const recordingQualityRef = useRef({
    measured: false,
    durationMs: 0,
    peakLevel: 0,
    voicedFrames: 0,
  })

  const releaseRecording = useCallback(() => {
    if (timerRef.current) clearInterval(timerRef.current)
    if (timeoutRef.current) clearTimeout(timeoutRef.current)
    if (vadIntervalRef.current) clearInterval(vadIntervalRef.current)
    timerRef.current = null
    timeoutRef.current = null
    vadIntervalRef.current = null
    if (webSpeechRef.current) {
      webSpeechRef.current.stop()
      webSpeechTranscriptRef.current = webSpeechRef.current.transcript() || webSpeechTranscriptRef.current
      webSpeechRef.current = null
    }
    audioContextRef.current?.close().catch(() => {})
    audioContextRef.current = null
    streamRef.current?.getTracks().forEach((track) => {
      track.onended = null
      track.stop()
    })
    streamRef.current = null
    setAudioLevel(0)
    setVadStatus('idle')
  }, [])

  const stopSpeaking = useCallback(() => {
    speechGenerationRef.current += 1
    speechAbortRef.current?.abort()
    speechAbortRef.current = null
    if (audioRef.current) {
      audioRef.current.pause()
      audioRef.current.currentTime = 0
      audioRef.current = null
    }
    globalThis.speechSynthesis?.cancel()
    pendingSpeechIdRef.current = null
    setSpeechMessageId(null)
    speakingIdRef.current = null
    setSpeakingId(null)
    speechStateRef.current = 'idle'
    setSpeechState('idle')
    setSpeechProvider('')
    setSpeechError('')
  }, [])

  const finishSpeaking = useCallback((continueConversation = false, generation = speechGenerationRef.current) => {
    if (generation !== speechGenerationRef.current) return
    audioRef.current = null
    speechAbortRef.current = null
    pendingSpeechIdRef.current = null
    setSpeechMessageId(null)
    speakingIdRef.current = null
    setSpeakingId(null)
    speechStateRef.current = 'idle'
    setSpeechState('idle')
    setSpeechProvider('')
    if (continueConversation) onSpeakingEnd?.()
  }, [onSpeakingEnd])

  const markSpeechPlaying = useCallback((messageId, provider, generation) => {
    if (generation !== speechGenerationRef.current) return
    pendingSpeechIdRef.current = messageId
    setSpeechMessageId(messageId)
    speakingIdRef.current = messageId
    setSpeakingId(messageId)
    speechStateRef.current = 'playing'
    setSpeechState('playing')
    setSpeechProvider(provider)
    setSpeechError('')
  }, [])

  const failSpeech = useCallback((message, generation) => {
    if (generation !== speechGenerationRef.current) return
    audioRef.current = null
    speechAbortRef.current = null
    pendingSpeechIdRef.current = null
    setSpeechMessageId(null)
    speakingIdRef.current = null
    setSpeakingId(null)
    speechStateRef.current = 'error'
    setSpeechState('error')
    setSpeechProvider('')
    setSpeechError(message)
    setError(message)
  }, [])

  const useSystemSpeech = useCallback(async (text, selectedVoice, messageId, generation, requestError) => {
    if (!globalThis.speechSynthesis || !globalThis.SpeechSynthesisUtterance) return false
    const systemVoices = await availableSystemVoices(globalThis.speechSynthesis)
    if (generation !== speechGenerationRef.current) return true
    const matchingVoice = systemVoiceForPlayback(systemVoices, selectedVoice)
    if (!matchingVoice) return false
    const profile = assistantVoiceProfile(selectedVoice)
    const utterance = new SpeechSynthesisUtterance(text)
    utterance.voice = matchingVoice
    utterance.rate = safeVoiceSpeed
    utterance.pitch = profile.gender === 'female' ? 1.03 : .98
    utterance.volume = safeOutputVolume
    let started = false
    const startTimeout = setTimeout(() => {
      if (started || generation !== speechGenerationRef.current) return
      globalThis.speechSynthesis.cancel()
      failSpeech('Windows blocked speech playback. Check the active audio output device, then start the session again.', generation)
    }, SYSTEM_SPEECH_START_TIMEOUT_MS)
    utterance.onstart = () => {
      started = true
      clearTimeout(startTimeout)
      markSpeechPlaying(messageId, 'system', generation)
    }
    utterance.onend = () => {
      clearTimeout(startTimeout)
      finishSpeaking(true, generation)
    }
    utterance.onerror = () => {
      clearTimeout(startTimeout)
      failSpeech(
        requestError?.message
          ? `Voice playback failed after the cloud voice was unavailable: ${requestError.message}`
          : 'Windows speech playback failed. Check the active audio output device and try again.',
        generation,
      )
    }
    globalThis.speechSynthesis.cancel()
    globalThis.speechSynthesis.resume?.()
    globalThis.speechSynthesis.speak(utterance)
    return true
  }, [failSpeech, finishSpeaking, markSpeechPlaying, safeOutputVolume, safeVoiceSpeed])

  const silenceMicrophoneForPlayback = useCallback(() => {
    recordingGenerationRef.current += 1
    discardRef.current = true
    webSpeechRef.current?.abort()
    webSpeechRef.current = null
    webSpeechTranscriptRef.current = ''
    setInterimTranscript('')
    const recorder = recorderRef.current
    if (recorder && recorder.state !== 'inactive') recorder.stop()
    else {
      releaseRecording()
      setState('idle')
    }
  }, [releaseRecording])

  const unlockAudioOutput = useCallback(() => {
    globalThis.speechSynthesis?.resume?.()
    if (!globalThis.Audio) return
    try {
      const silentAudio = new Audio(SILENT_WAV_DATA_URL)
      silentAudio.volume = 0
      void silentAudio.play().then(() => {
        silentAudio.pause()
      }).catch(() => {})
    } catch {
      // The visible speech error handles output policies that remain blocked.
    }
  }, [])

  const speak = useCallback(async (text, messageId) => {
    if (speakingIdRef.current === messageId || pendingSpeechIdRef.current === messageId) {
      stopSpeaking()
      return
    }
    const readable = speechText(text)
    if (!readable) return
    stopSpeaking()
    silenceMicrophoneForPlayback()
    setError('')
    setSpeechError('')
    pendingSpeechIdRef.current = messageId
    setSpeechMessageId(messageId)
    speechStateRef.current = 'preparing'
    setSpeechState('preparing')
    setSpeechProvider('')
    const generation = speechGenerationRef.current
    let fallbackStarted = false
    const startSystemFallback = async (requestError) => {
      if (fallbackStarted || generation !== speechGenerationRef.current) return
      fallbackStarted = true
      audioRef.current = null
      speechAbortRef.current?.abort()
      speechAbortRef.current = null
      const profile = assistantVoiceProfile(voice)
      if (profile.custom) {
        failSpeech(
          `${profile.name} could not be generated. ${requestError?.message || 'The custom female voice is not activated on this server yet.'}`,
          generation,
        )
        return
      }
      if (await useSystemSpeech(readable, voice, messageId, generation, requestError)) return
      failSpeech(
        `${profile.name} could not be generated and Windows speech output is unavailable. `
        + `${requestError?.message || 'Check the active audio output device and try again.'}`,
        generation,
      )
    }
    try {
      const profile = assistantVoiceProfile(voice)
      if (!online) throw new Error('MAX is offline')
      if (!profile.custom && Date.now() < cloudTtsCooldownUntilRef.current) {
        throw Object.assign(new Error('Cloud voice cooldown active; using local Windows speech'), { status: 429, localBypass: true })
      }
      const abortController = new AbortController()
      speechAbortRef.current = abortController
      const result = await assistantApi.speak(readable, voice, {
        signal: abortController.signal,
        timeoutMs: TTS_PREPARE_TIMEOUT_MS,
      })
      if (generation !== speechGenerationRef.current) return
      if ((result.voice && result.voice !== profile.id)
        || (result.gender && result.gender !== profile.gender)) {
        throw new Error(`MAX received the wrong ${profile.gender} voice from the speech service.`)
      }
      cloudTtsCooldownUntilRef.current = 0
      speechAbortRef.current = null
      const audio = new Audio(result.audioDataUrl)
      audioRef.current = audio
      audio.preload = 'auto'
      audio.volume = safeOutputVolume
      audio.playbackRate = safeVoiceSpeed
      audio.onplaying = () => markSpeechPlaying(messageId, result.provider || 'cloud', generation)
      audio.onended = () => finishSpeaking(true, generation)
      audio.onerror = () => {
        void startSystemFallback(new Error('The generated audio could not be played.'))
      }
      await audio.play()
      if (!audio.paused) markSpeechPlaying(messageId, result.provider || 'cloud', generation)
    } catch (requestError) {
      const errStatus = Number(requestError?.status || 0)
      if (errStatus === 429 || errStatus === 503) {
        cloudTtsCooldownUntilRef.current = Date.now() + CLOUD_TTS_COOLDOWN_MS
      }
      await startSystemFallback(requestError)
    }
  }, [failSpeech, finishSpeaking, markSpeechPlaying, online, safeOutputVolume, safeVoiceSpeed, silenceMicrophoneForPlayback, stopSpeaking, useSystemSpeech, voice])

  useEffect(() => {
    if (audioRef.current) audioRef.current.volume = safeOutputVolume
    if (audioRef.current) audioRef.current.playbackRate = safeVoiceSpeed
  }, [safeOutputVolume, safeVoiceSpeed])

  const finishRecording = useCallback(async (recordedMimeType) => {
    releaseRecording()
    recorderRef.current = null
    setElapsedSeconds(0)
    const browserTranscript = webSpeechTranscriptRef.current.trim()
    if (discardRef.current) {
      discardRef.current = false
      chunksRef.current = []
      webSpeechTranscriptRef.current = ''
      setInterimTranscript('')
      recordingStateRef.current = 'idle'
      setLifecycle(VOICE_LIFECYCLE_STATES.IDLE)
      setState('idle')
      return
    }
    if (!hasUsableVoiceSignal(recordingQualityRef.current) && !browserTranscript) {
      chunksRef.current = []
      recordingStateRef.current = 'error'
      setLifecycle(VOICE_LIFECYCLE_STATES.ERROR)
      setState('error')
      setError('I could not hear a clear voice. Select the correct microphone in Settings, move closer, and speak while the voice bars are moving.')
      return
    }
    if (browserTranscript) {
      chunksRef.current = []
      setInterimTranscript(browserTranscript)
      setLifecycle(VOICE_LIFECYCLE_STATES.AUTO_SUBMITTING)
      if (!submittedTranscriptRef.current) {
        submittedTranscriptRef.current = true
        onTranscript(browserTranscript)
      }
      recordingStateRef.current = 'ready'
      setState('ready')
      return
    }
    const mimeType = baseRecordingMime(recordedMimeType)
    const blob = new Blob(chunksRef.current, { type: mimeType })
    chunksRef.current = []
    if (!blob.size) {
      recordingStateRef.current = 'error'
      setLifecycle(VOICE_LIFECYCLE_STATES.ERROR)
      setState('error')
      setError('No audio was recorded. Please try again.')
      return
    }
    recordingStateRef.current = 'transcribing'
    setLifecycle(VOICE_LIFECYCLE_STATES.TRANSCRIBING)
    setState('transcribing')
    const controller = new AbortController()
    transcribeAbortRef.current?.abort()
    transcribeAbortRef.current = controller
    try {
      const file = new File(
        [blob],
        `mymate-voice-${Date.now()}.${recordingExtension(mimeType)}`,
        { type: mimeType },
      )
      const audio = await prepareAssistantAttachment(file)
      const result = await assistantApi.transcribe(audio, { signal: controller.signal })
      if (controller.signal.aborted || discardRef.current) {
        recordingStateRef.current = 'idle'
        setLifecycle(VOICE_LIFECYCLE_STATES.IDLE)
        setState('idle')
        return
      }
      const cleanTranscript = String(result?.text || '').trim()
      if (!cleanTranscript) {
        recordingStateRef.current = 'error'
        setLifecycle(VOICE_LIFECYCLE_STATES.ERROR)
        setState('error')
        setError('No clear speech was detected. Speak clearly and try again.')
        return
      }
      setInterimTranscript(cleanTranscript)
      setLifecycle(VOICE_LIFECYCLE_STATES.AUTO_SUBMITTING)
      if (!submittedTranscriptRef.current) {
        submittedTranscriptRef.current = true
        onTranscript(cleanTranscript)
      }
      recordingStateRef.current = 'ready'
      setState('ready')
    } catch (transcriptionError) {
      if (transcriptionError?.aborted || transcriptionError?.code === 'REQUEST_CANCELLED' || controller.signal.aborted || discardRef.current) {
        recordingStateRef.current = 'idle'
        setLifecycle(VOICE_LIFECYCLE_STATES.IDLE)
        setState('idle')
        return
      }
      const fallbackTranscript = webSpeechTranscriptRef.current.trim()
      if (fallbackTranscript) {
        setInterimTranscript(fallbackTranscript)
        setLifecycle(VOICE_LIFECYCLE_STATES.AUTO_SUBMITTING)
        if (!submittedTranscriptRef.current) {
          submittedTranscriptRef.current = true
          onTranscript(fallbackTranscript)
        }
        recordingStateRef.current = 'ready'
        setState('ready')
        return
      }
      recordingStateRef.current = 'error'
      setLifecycle(VOICE_LIFECYCLE_STATES.ERROR)
      setState('error')
      setError(transcriptionError.offline
        ? 'Your microphone worked, but MAX could not reach the server to understand the recording. Start the server and try again.'
        : transcriptionError.message || 'MAX could not understand that recording.')
    } finally {
      if (transcribeAbortRef.current === controller) {
        transcribeAbortRef.current = null
      }
    }
  }, [onTranscript, releaseRecording])

  const stopRecording = useCallback(() => {
    const recorder = recorderRef.current
    if (recorder && recorder.state !== 'inactive') {
      setLifecycle(VOICE_LIFECYCLE_STATES.RECORDING_STOPPED)
      recorder.stop()
    }
  }, [])

  const detectFinishedSpeaking = useCallback((stream) => {
    const AudioContextClass = globalThis.AudioContext || globalThis.webkitAudioContext
    if (!AudioContextClass) {
      setVadStatus('unavailable')
      return
    }
    setVadStatus('calibrating')
    try {
      const context = new AudioContextClass()
      const analyser = context.createAnalyser()
      analyser.fftSize = 512
      const source = context.createMediaStreamSource(stream)
      source.connect(analyser)
      // Keep Chromium/Electron audio graph pulling PCM samples reliably with zero speaker output
      if (typeof context.createGain === 'function' && context.destination) {
        const silentSink = context.createGain()
        silentSink.gain.value = 0
        analyser.connect(silentSink)
        silentSink.connect(context.destination)
      }
      audioContextRef.current = context
      const samples = new Uint8Array(analyser.fftSize)
      const startedAt = performance.now()
      const vadSession = createVadSession({
        silenceTimeoutMs,
        minHoldBeforeAutoStopMs: 1000,
        preSpeechTimeoutMs: 12_000,
        startedAt,
      })
      let lastVisualUpdateAt = 0
      let displayedLevel = 0
      const measure = () => {
        if (recorderRef.current?.state !== 'recording') return
        if (context.state !== 'running') {
          recordingQualityRef.current.measured = false
          return
        }
        analyser.getByteTimeDomainData(samples)
        let energy = 0
        let peak = 0
        for (const sample of samples) {
          const centered = (sample - 128) / 128
          energy += centered * centered
          const absCentered = Math.abs(centered)
          if (absCentered > peak) peak = absCentered
        }
        const level = Math.sqrt(energy / samples.length)
        const now = performance.now()
        const quality = recordingQualityRef.current
        quality.measured = true
        quality.durationMs = now - startedAt
        quality.peakLevel = Math.max(quality.peakLevel, Math.max(level, peak * 0.32))
        if (Math.max(level, peak * 0.32) >= MIN_CLEAR_VOICE_LEVEL) quality.voicedFrames += 1

        const vadResult = vadSession.evaluateFrame({
          rms: level,
          peak,
          now,
          hasInterimSpeech: Boolean(webSpeechTranscriptRef.current.trim()),
        })
        const { heardSpeech, noiseFloor, lastSpeechAt } = vadSession.state

        if (now - lastVisualUpdateAt >= 90) {
          const targetLevel = Math.min(.86, Math.max(0, (vadResult.effectiveLevel - (noiseFloor * .5)) * 8.0))
          const smoothing = targetLevel > displayedLevel ? .38 : .16
          displayedLevel += (targetLevel - displayedLevel) * smoothing
          setAudioLevel(displayedLevel)
          lastVisualUpdateAt = now
        }

        if (vadResult.phase === VOICE_LIFECYCLE_STATES.SPEECH_DETECTED) {
          setVadStatus('speech_detected')
          setLifecycle(VOICE_LIFECYCLE_STATES.SPEECH_DETECTED)
        } else if (vadResult.phase === VOICE_LIFECYCLE_STATES.SILENCE_DETECTED) {
          setVadStatus('silence_detected')
          setLifecycle(VOICE_LIFECYCLE_STATES.SILENCE_DETECTED)
        }

        if (vadResult.action === 'stop') {
          if (autoStopOnSilence && heardSpeech && now - startedAt > 1000 && now - lastSpeechAt >= boundedVadSilenceMs(silenceTimeoutMs)) {
            stopRecording()
          } else {
            stopRecording()
          }
          return
        }
      }
      const beginMeasuring = async () => {
        if (await ensureAudioContextRunning(context)
          && recorderRef.current?.state === 'recording') {
          setVadStatus('listening')
          if (vadIntervalRef.current) clearInterval(vadIntervalRef.current)
          vadIntervalRef.current = setInterval(measure, 50)
          measure()
        } else {
          recordingQualityRef.current.measured = false
          setVadStatus('unavailable')
        }
      }
      void beginMeasuring()
    } catch {
      // Manual Stop and the hard recording limit remain available when audio analysis is unsupported.
      setVadStatus('unavailable')
    }
  }, [autoStopOnSilence, silenceTimeoutMs, stopRecording])

  const cancelRecording = useCallback(() => {
    recordingGenerationRef.current += 1
    discardRef.current = true
    transcribeAbortRef.current?.abort()
    transcribeAbortRef.current = null
    setError('')
    setPermissionBlocked(false)
    webSpeechRef.current?.abort()
    webSpeechRef.current = null
    webSpeechTranscriptRef.current = ''
    setInterimTranscript('')
    const recorder = recorderRef.current
    recorderRef.current = null
    if (recorder && recorder.state !== 'inactive') {
      try {
        recorder.onstop = null
        recorder.onerror = null
        recorder.stop()
      } catch {
        // Ignore stop errors on cancelled recorder
      }
    }
    releaseRecording()
    recordingStateRef.current = 'idle'
    setLifecycle(VOICE_LIFECYCLE_STATES.IDLE)
    setState('idle')
  }, [releaseRecording])

  const startRecording = useCallback(async () => {
    if (['requesting', 'recording', 'transcribing'].includes(recordingStateRef.current)) return
    if (speechStateRef.current === 'preparing' || speechStateRef.current === 'playing') return
    if (!navigator.mediaDevices?.getUserMedia || !globalThis.MediaRecorder) {
      recordingStateRef.current = 'error'
      setState('error')
      setError('Voice recording is not supported on this device.')
      return
    }
    stopSpeaking()
    transcribeAbortRef.current?.abort()
    transcribeAbortRef.current = null
    setError('')
    setPermissionBlocked(false)
    recordingStateRef.current = 'requesting'
    setState('requesting')
    setElapsedSeconds(0)
    setAudioLevel(0)
    setInterimTranscript('')
    webSpeechTranscriptRef.current = ''
    discardRef.current = false
    submittedTranscriptRef.current = false
    const recordingGeneration = ++recordingGenerationRef.current
    try {
      const access = await getDesktopMicrophoneAccess().catch(() => 'unknown')
      if (recordingGeneration !== recordingGenerationRef.current) return
      if (access === 'denied' || access === 'restricted') {
        setPermissionBlocked(true)
        recordingStateRef.current = 'error'
        setState('error')
        setError('Windows is blocking microphone access for desktop applications. Open Microphone privacy settings, enable access, then try again.')
        return
      }
      const audioConstraints = (deviceId = '') => ({
          autoGainControl: true,
          channelCount: { ideal: 1 },
          echoCancellation: true,
          noiseSuppression: true,
          sampleRate: { ideal: 48_000 },
          sampleSize: { ideal: 16 },
          ...(deviceId ? { deviceId: { exact: deviceId } } : {}),
      })
      let initialDeviceId = microphoneDeviceId
      if (!initialDeviceId && navigator.mediaDevices.enumerateDevices) {
        try {
          const devices = await navigator.mediaDevices.enumerateDevices()
          const preferred = preferredMicrophoneDevice(devices)
          if (preferred?.deviceId && !['default', 'communications'].includes(preferred.deviceId)) {
            initialDeviceId = preferred.deviceId
          }
        } catch {
          // Proceed with default device lookup
        }
      }
      let stream
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          audio: audioConstraints(initialDeviceId),
          video: false,
        })
      } catch (selectedDeviceError) {
        if (!initialDeviceId || !['NotFoundError', 'OverconstrainedError', 'ConstraintNotSatisfiedError'].includes(selectedDeviceError?.name)) {
          throw selectedDeviceError
        }
        stream = await navigator.mediaDevices.getUserMedia({
          audio: audioConstraints(),
          video: false,
        })
      }
      if (recordingGeneration !== recordingGenerationRef.current
        || speechStateRef.current === 'preparing'
        || speechStateRef.current === 'playing') {
        stream.getTracks().forEach((track) => track.stop())
        recordingStateRef.current = 'idle'
        setLifecycle(VOICE_LIFECYCLE_STATES.IDLE)
        setState('idle')
        return
      }
      const microphoneTrack = stream.getAudioTracks()[0]
      if (!microphoneTrack || microphoneTrack.readyState !== 'live') {
        stream.getTracks().forEach((track) => track.stop())
        throw new DOMException('The selected microphone is not producing a live audio track.', 'NotReadableError')
      }
      microphoneTrack.enabled = true
      microphoneTrack.onended = () => {
        if (recordingGeneration !== recordingGenerationRef.current || discardRef.current) return
        if (recordingStateRef.current !== 'recording') return
        discardRef.current = true
        const activeRecorder = recorderRef.current
        recorderRef.current = null
        if (activeRecorder && activeRecorder.state !== 'inactive') {
          try {
            activeRecorder.onstop = null
            activeRecorder.onerror = null
            activeRecorder.stop()
          } catch {
            // Ignore recorder stop errors after device removal
          }
        }
        releaseRecording()
        recordingStateRef.current = 'error'
        setState('error')
        setError('The microphone was disconnected during recording. Reconnect your microphone and try again.')
      }
      setMicrophoneLabel(microphoneTrack.label || 'Windows default microphone')
      streamRef.current = stream
      const preferredMimeType = selectRecordingMime(MediaRecorder)
      const recorder = new MediaRecorder(stream, preferredMimeType ? { mimeType: preferredMimeType } : undefined)
      recorderRef.current = recorder
      chunksRef.current = []
      recordingQualityRef.current = {
        measured: false,
        durationMs: 0,
        peakLevel: 0,
        voicedFrames: 0,
      }
      recorder.ondataavailable = (event) => {
        if (event.data?.size) chunksRef.current.push(event.data)
      }
      recorder.onerror = (event) => {
        setError(microphoneErrorMessage(event.error))
        recordingStateRef.current = 'error'
        setState('error')
        releaseRecording()
      }
      recorder.onstop = () => finishRecording(recorder.mimeType || preferredMimeType)
      recorder.start(250)
      const webSpeech = createWebSpeechSession({
        onTranscript: ({ text }) => {
          webSpeechTranscriptRef.current = text
          setInterimTranscript(text)
        },
      })
      if (webSpeech?.start()) webSpeechRef.current = webSpeech
      detectFinishedSpeaking(stream)
      const startedAt = Date.now()
      recordingStateRef.current = 'recording'
      setLifecycle(VOICE_LIFECYCLE_STATES.LISTENING)
      setState('recording')
      timerRef.current = setInterval(() => {
        setElapsedSeconds(Math.min(
          MAX_VOICE_RECORDING_SECONDS,
          Math.floor((Date.now() - startedAt) / 1000),
        ))
      }, 500)
      timeoutRef.current = setTimeout(stopRecording, MAX_VOICE_RECORDING_SECONDS * 1000)
    } catch (recordingError) {
      releaseRecording()
      setPermissionBlocked(['NotAllowedError', 'SecurityError'].includes(recordingError?.name))
      recordingStateRef.current = 'error'
      setLifecycle(VOICE_LIFECYCLE_STATES.ERROR)
      setState('error')
      setError(microphoneErrorMessage(recordingError))
    }
  }, [detectFinishedSpeaking, finishRecording, microphoneDeviceId, releaseRecording, stopRecording, stopSpeaking])

  const clearStatus = useCallback(() => {
    setError('')
    setPermissionBlocked(false)
    recordingStateRef.current = 'idle'
    setLifecycle(VOICE_LIFECYCLE_STATES.IDLE)
    setState('idle')
    setInterimTranscript('')
    if (speechStateRef.current === 'error') {
      speechStateRef.current = 'idle'
      setSpeechState('idle')
      setSpeechError('')
    }
  }, [])

  const markAiResponding = useCallback(() => {
    setLifecycle(VOICE_LIFECYCLE_STATES.AI_RESPONDING)
  }, [])

  const markLifecycleIdle = useCallback(() => {
    setLifecycle((current) => (current === VOICE_LIFECYCLE_STATES.AI_RESPONDING ? VOICE_LIFECYCLE_STATES.IDLE : current))
  }, [])

  const speakReply = useCallback((text, messageId) => {
    if (voiceRepliesEnabled) void speak(text, messageId)
  }, [speak, voiceRepliesEnabled])

  useEffect(() => () => {
    recordingGenerationRef.current += 1
    speechGenerationRef.current += 1
    speechAbortRef.current?.abort()
    transcribeAbortRef.current?.abort()
    discardRef.current = true
    const recorder = recorderRef.current
    if (recorder && recorder.state !== 'inactive') recorder.stop()
    releaseRecording()
    if (audioRef.current) audioRef.current.pause()
    globalThis.speechSynthesis?.cancel()
  }, [releaseRecording])

  return {
    state,
    error,
    elapsedSeconds,
    audioLevel,
    microphoneLabel,
    permissionBlocked,
    speakingId,
    speechMessageId,
    speechState,
    speechError,
    speechProvider,
    vadStatus,
    lifecycle,
    interimTranscript,
    startRecording,
    stopRecording,
    cancelRecording,
    clearStatus,
    markAiResponding,
    markLifecycleIdle,
    speak,
    speakReply,
    stopSpeaking,
    unlockAudioOutput,
  }
}
