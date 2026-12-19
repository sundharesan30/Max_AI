export function webSpeechRecognitionConstructor(scope = globalThis) {
  if (scope?.navigator?.userAgent?.includes('Electron') || scope?.mymateDesktop) {
    return null
  }
  return scope?.SpeechRecognition || scope?.webkitSpeechRecognition || null
}

export function createWebSpeechSession({
  scope = globalThis,
  language,
  onTranscript,
  onError,
} = {}) {
  const Recognition = webSpeechRecognitionConstructor(scope)
  if (!Recognition) return null

  const recognition = new Recognition()
  recognition.continuous = true
  recognition.interimResults = true
  recognition.maxAlternatives = 1
  recognition.lang = language || scope?.navigator?.language || 'en-US'
  let finalTranscript = ''
  let latestTranscript = ''

  recognition.onresult = (event) => {
    let interimTranscript = ''
    for (let index = event.resultIndex; index < event.results.length; index += 1) {
      const text = String(event.results[index]?.[0]?.transcript || '').trim()
      if (!text) continue
      if (event.results[index].isFinal) {
        finalTranscript = `${finalTranscript} ${text}`.trim()
      } else {
        interimTranscript = `${interimTranscript} ${text}`.trim()
      }
    }
    latestTranscript = `${finalTranscript} ${interimTranscript}`.trim()
    onTranscript?.({
      text: latestTranscript,
      finalText: finalTranscript,
      interimText: interimTranscript,
    })
  }
  recognition.onerror = (event) => onError?.(event?.error || 'speech-recognition-error')

  return {
    start() {
      try {
        recognition.start()
        return true
      } catch {
        return false
      }
    },
    stop() {
      try { recognition.stop() } catch { /* Recognition may already be stopped. */ }
    },
    abort() {
      try { recognition.abort() } catch { /* Recognition may already be stopped. */ }
    },
    transcript() {
      return latestTranscript || finalTranscript
    },
  }
}
