import { useEffect } from 'react'
import { createPortal } from 'react-dom'
import { formatVoiceDuration } from '../../utils/voiceAssistant.js'
import Strands from '../effects/Strands.jsx'

const activeStates = new Set(['requesting', 'recording', 'transcribing', 'ready', 'error'])
const strandColors = ['#E50914', '#B20710', '#FF3B45']

export default function VoiceRecordingOverlay({
  state,
  lifecycle = 'IDLE',
  vadStatus = 'idle',
  error,
  elapsedSeconds,
  audioLevel,
  microphoneLabel,
  transcriptPreview = '',
  continuousMode = false,
  permissionBlocked,
  onStop,
  onCancel,
  onRetry,
  onOpenSettings,
  onSubmit,
  onContinue,
}) {
  const isActive = activeStates.has(state)
  const handleDismiss = onContinue || onCancel

  useEffect(() => {
    window.dispatchEvent(new CustomEvent('mymate:voice-animation', { detail: { active: isActive } }))
    return () => {
      if (isActive) window.dispatchEvent(new CustomEvent('mymate:voice-animation', { detail: { active: false } }))
    }
  }, [isActive])

  useEffect(() => {
    if (!isActive) return
    const handleKeyDown = (e) => {
      if (e.key === 'Escape') {
        handleDismiss?.()
      }
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [handleDismiss, isActive])

  if (!isActive) return null
  const strandEnergy = state === 'recording' ? Math.max(.34, Math.min(1, audioLevel * 2.4)) : .3

  return createPortal(
    <section className={`minimal-voice-overlay ${state}`} role="dialog" aria-modal="true" aria-labelledby="voice-status-title">
      <div className="minimal-voice-backdrop" onClick={handleDismiss} />

      <div className="dashboard-mic-strands-fullscreen" aria-hidden="true">
        <Strands
          className="dashboard-mic-strands"
          colors={strandColors}
          count={3}
          speed={state === 'recording' ? .5 + strandEnergy * .25 : .35}
          amplitude={1 + strandEnergy * .55}
          waviness={1}
          thickness={.7 + strandEnergy * .18}
          glow={2.6}
          taper={3}
          spread={1}
          intensity={.45 + strandEnergy * .35}
          saturation={1.5}
          opacity={1}
          scale={1.5}
          glass={false}
        />
      </div>

      <div className="dashboard-voice-panel minimal-voice-card" style={{ position: 'relative' }}>
        <button
          className="minimal-voice-close-icon"
          type="button"
          onClick={handleDismiss}
          aria-label="Close"
          style={{
            position: 'absolute',
            top: '12px',
            right: '12px',
            background: 'none',
            border: 'none',
            color: 'rgba(255, 255, 255, 0.6)',
            fontSize: '16px',
            cursor: 'pointer',
            padding: '4px 8px',
            borderRadius: '6px',
            lineHeight: 1,
            zIndex: 2,
          }}
        >
          ✕
        </button>
        <div className="minimal-voice-info">
          <h3 id="voice-status-title">
            {state === 'requesting'
              ? 'Connecting microphone…'
              : state === 'recording'
                ? (vadStatus === 'silence_detected' || lifecycle === 'SILENCE_DETECTED'
                  ? 'Pause detected — submitting shortly…'
                  : vadStatus === 'speech_detected' || lifecycle === 'SPEECH_DETECTED'
                    ? 'Listening — hearing you…'
                    : 'Listening…')
              : state === 'transcribing'
                ? 'Transcribing…'
                : state === 'ready'
                  ? 'Submitting…'
                  : 'Microphone error'}
          </h3>
          {state === 'recording' && (
            <span className="minimal-voice-timer">{formatVoiceDuration(elapsedSeconds)}</span>
          )}
          {continuousMode && <span className="minimal-voice-mode">Walk &amp; talk is on</span>}
          {transcriptPreview && (
            <p className="minimal-voice-transcript" aria-live="polite">{transcriptPreview}</p>
          )}
          {error && <p className="minimal-voice-error">{error}</p>}
        </div>

        <div className="minimal-voice-actions">
          {state === 'recording' && (
            <>
              <button className="button primary compact" type="button" onClick={onStop}>Stop</button>
              <button className="button ghost compact" type="button" onClick={onCancel}>Cancel</button>
            </>
          )}
          {state === 'error' && (
            <>
              {permissionBlocked && (
                <button className="button primary compact" type="button" onClick={onOpenSettings}>Settings</button>
              )}
              <button className="button primary compact" type="button" onClick={onRetry}>Retry</button>
              <button className="button ghost compact" type="button" onClick={onContinue}>Close</button>
            </>
          )}
          {state === 'ready' && (
            <>
              <button className="button primary compact" type="button" onClick={onSubmit}>Send</button>
              <button className="button ghost compact" type="button" onClick={onContinue}>Edit</button>
            </>
          )}
        </div>
      </div>
    </section>,
    document.body,
  )
}

