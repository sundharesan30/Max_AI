import { useEffect, useMemo, useState } from 'react'
import { detectSeason, generateSeasonParticles } from '../../utils/seasonalAtmosphere.js'

export default function SeasonalAtmosphere({ enabled = true, region = 'india' }) {
  const [reducedMotion, setReducedMotion] = useState(() => (
    typeof window !== 'undefined'
      ? Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches)
      : false
  ))

  useEffect(() => {
    const media = window.matchMedia?.('(prefers-reduced-motion: reduce)')
    if (!media) return undefined
    const update = () => setReducedMotion(Boolean(media.matches))
    update()
    media.addEventListener?.('change', update)
    return () => media.removeEventListener?.('change', update)
  }, [])

  const season = useMemo(() => detectSeason(new Date(), region), [region])
  const particles = useMemo(
    () => (enabled && !reducedMotion ? generateSeasonParticles(season) : []),
    [enabled, reducedMotion, season],
  )

  if (!enabled) return null

  return (
    <div className={`mymate-season-layer season-${season}`} aria-hidden="true">
      <div className="mymate-season-glow" />
      {particles.map((particle) => (
        <span
          key={particle.id}
          className={`mymate-season-particle ${season}`}
          style={{
            left: particle.left,
            width: `${particle.size}px`,
            height: season === 'rainy' ? '14px' : `${particle.size}px`,
            opacity: particle.opacity,
            animationDelay: particle.delay,
            animationDuration: particle.duration,
            '--season-drift': particle.drift,
          }}
        />
      ))}
    </div>
  )
}
