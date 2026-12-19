import { useMemo } from 'react'
import { voiceWaveLevels } from '../../utils/voiceAssistant.js'
import './LiveAudioOrb.css'

const STATE_LABELS = Object.freeze({
  idle: 'Waiting to start',
  ready: 'Ready',
  listening: 'Microphone active',
  thinking: 'Processing',
  speaking: 'MAX voice active',
  error: 'Audio needs attention',
})

const INPUT_LEVELS = Object.freeze([14, 22, 30, 38, 30, 22, 14])

export default function LiveAudioOrb({
  state = 'idle',
  audioLevel = 0,
  status,
  meta,
  elapsed,
}) {
  const visualLevel = state === 'listening'
    ? Math.max(.08, Math.min(1, Number(audioLevel) || 0))
    : state === 'speaking'
      ? .64
      : state === 'thinking'
        ? .42
        : state === 'error'
          ? .08
          : .14
  const bars = useMemo(() => voiceWaveLevels(visualLevel, 19), [visualLevel])

  return (
    <section
      className={`live-orb-shell ${state}`}
      style={{ '--live-audio-level': visualLevel }}
      aria-live="polite"
      aria-label={STATE_LABELS[state] || STATE_LABELS.idle}
    >
      <div className="live-orb-visual" aria-hidden="true">
        <span className="live-orb-aura" />
        <span className="live-orb-ripple ripple-one" />
        <span className="live-orb-ripple ripple-two" />
        <span className="live-orb-ripple ripple-three" />
        <span className="live-orb-spectrum" />
        <span className="live-orb-orbit orbit-one" />
        <span className="live-orb-orbit orbit-two" />
        <div className="live-orb-core">
          <span className="live-orb-liquid liquid-one" />
          <span className="live-orb-liquid liquid-two" />
          <span className="live-orb-highlight" />
          <span className="live-orb-seed" />
          <div className="live-orb-input-meter">
            {INPUT_LEVELS.map((height, index) => (
              <i
                key={`${height}-${index}`}
                style={{
                  '--input-delay': `${index * -64}ms`,
                  '--input-height': `${height}px`,
                }}
              />
            ))}
          </div>
          <div className="live-orb-wave">
            {bars.map((height, index) => (
              <i
                key={index}
                style={{
                  '--bar-delay': `${index * -46}ms`,
                  '--bar-height': `${7 + (height * 44)}px`,
                }}
              />
            ))}
          </div>
        </div>
      </div>

      <div className="live-orb-status" key={`${state}-${status}`}>
        <span className={`live-state-pill ${state}`}><i />{STATE_LABELS[state] || STATE_LABELS.idle}</span>
        <strong>{status}</strong>
        {meta && <small>{meta}</small>}
        {elapsed && <time>{elapsed}</time>}
      </div>
    </section>
  )
}
