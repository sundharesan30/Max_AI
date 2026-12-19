import { useEffect, useState } from 'react'
import { assistantApi } from '../services/assistantApi.js'
import { isLocalWakeWordSupported } from '../utils/wakeWord.js'

const unavailableCapabilities = Object.freeze({
  customVoiceConfigured: false,
  wakeWordSupported: false,
})

export function useVoiceCapabilities(online = true, externalStatus = null) {
  const [capabilities, setCapabilities] = useState(() => ({
    customVoiceConfigured: Boolean(externalStatus?.voice?.customVoiceConfigured),
    wakeWordSupported: isLocalWakeWordSupported(),
  }))

  useEffect(() => {
    let active = true
    const wakeWordSupported = isLocalWakeWordSupported()
    if (!online) {
      setCapabilities({ ...unavailableCapabilities, wakeWordSupported })
      return () => { active = false }
    }
    if (externalStatus) {
      setCapabilities({
        customVoiceConfigured: Boolean(externalStatus?.voice?.customVoiceConfigured),
        wakeWordSupported,
      })
      return () => { active = false }
    }
    assistantApi.status()
      .then((status) => {
        if (!active) return
        setCapabilities({
          customVoiceConfigured: Boolean(status?.voice?.customVoiceConfigured),
          wakeWordSupported,
        })
      })
      .catch(() => {
        if (active) setCapabilities({ ...unavailableCapabilities, wakeWordSupported })
      })
    return () => { active = false }
  }, [externalStatus, online])

  return capabilities
}
