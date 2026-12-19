const WAKE_PHRASES = [
  'hey max',
  'hay max',
  'okay max',
  'ok max',
  'hello max',
  'he max',
]

export function isLocalWakeWordSupported(scope = globalThis) {
  if (!scope || typeof scope.window === 'undefined') return false
  if (scope?.navigator?.userAgent?.includes('Electron') || scope?.mymateDesktop) {
    return false
  }
  return Boolean(scope.window.SpeechRecognition || scope.window.webkitSpeechRecognition)
}

export function extractCommandAfterWakePhrase(transcript) {
  const raw = String(transcript || '').trim()
  if (!raw) return null
  const lower = raw.toLowerCase()
  for (const phrase of WAKE_PHRASES) {
    const idx = lower.indexOf(phrase)
    if (idx !== -1) {
      return raw.slice(idx + phrase.length).replace(/^[\s,.:;-]+/, '').trim()
    }
  }
  return null
}

export function containsWakePhrase(transcript) {
  return extractCommandAfterWakePhrase(transcript) !== null
}

export function createWakeWordController({ onWake, onStateChange, onError } = {}) {
  let recognition = null
  let active = false
  let paused = false

  const emitState = (next) => onStateChange?.(next)

  const stop = () => {
    active = false
    paused = false
    if (recognition) {
      try {
        recognition.onend = null
        recognition.onerror = null
        recognition.onresult = null
        recognition.stop()
      } catch {
        // Ignore stop errors after recognition ends
      }
      recognition = null
    }
    emitState('off')
  }

  const start = async () => {
    if (!isLocalWakeWordSupported()) {
      onError?.('Local wake-word detection is unavailable on this runtime. Push-to-talk still works without cloud idle listening.')
      emitState('unsupported')
      return false
    }
    if (active) return true
    if (globalThis.navigator?.mediaDevices?.getUserMedia) {
      let probeStream
      try {
        probeStream = await globalThis.navigator.mediaDevices.getUserMedia({ audio: true, video: false })
      } catch (err) {
        onError?.(err?.message || 'Microphone permission is required before enabling wake-word listening.')
        emitState('blocked')
        return false
      } finally {
        probeStream?.getTracks().forEach((t) => t.stop())
      }
    }

    const SpeechRec = globalThis.window.SpeechRecognition || globalThis.window.webkitSpeechRecognition
    recognition = new SpeechRec()
    recognition.continuous = true
    recognition.interimResults = true
    recognition.lang = 'en-US'

    active = true
    paused = false
    emitState('listening')

    recognition.onresult = (event) => {
      if (!active || paused) return
      for (let i = event.resultIndex; i < event.results.length; i += 1) {
        const text = event.results[i]?.[0]?.transcript || ''
        const trailing = extractCommandAfterWakePhrase(text)
        if (trailing !== null) {
          paused = true
          emitState('triggered')
          try {
            recognition?.stop()
          } catch {
            // Ignore
          }
          onWake?.(trailing)
          return
        }
      }
    }

    recognition.onerror = (event) => {
      if (event?.error === 'not-allowed' || event?.error === 'service-not-allowed') {
        stop()
        onError?.('Microphone permission denied for wake-word detection.')
      }
    }

    recognition.onend = () => {
      if (!active || paused) return
      setTimeout(() => {
        if (!active || paused || !recognition) return
        try {
          recognition.start()
        } catch {
          // Wait for explicit resume
        }
      }, 350)
    }

    try {
      recognition.start()
      return true
    } catch (err) {
      stop()
      onError?.(err?.message || 'Unable to start local wake-word recognition.')
      return false
    }
  }

  const pause = () => {
    paused = true
    if (recognition) {
      try { recognition.stop() } catch {}
    }
    if (active) emitState('paused')
  }

  const resume = () => {
    if (!active || !paused || !recognition) return
    paused = false
    emitState('listening')
    try { recognition.start() } catch {}
  }

  return {
    start,
    stop,
    pause,
    resume,
    isActive: () => active,
  }
}
