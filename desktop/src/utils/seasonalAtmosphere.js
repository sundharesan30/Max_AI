export const SEASON_REGIONS = Object.freeze([
  { id: 'india', label: 'India (Default)' },
  { id: 'northern_hemisphere', label: 'Northern Hemisphere' },
  { id: 'southern_hemisphere', label: 'Southern Hemisphere' },
])

export const SEASON_CATALOG = Object.freeze({
  winter: { id: 'winter', label: 'Winter', description: 'Subtle falling snow with soft cool lighting' },
  summer: { id: 'summer', label: 'Summer', description: 'Gentle warm sun-lit ambient glow' },
  rainy: { id: 'rainy', label: 'Rainy Season', description: 'Subtle light rain with cool slate atmosphere' },
  spring: { id: 'spring', label: 'Spring', description: 'Soft natural ambient drift' },
})

const VALID_REGIONS = new Set(SEASON_REGIONS.map((item) => item.id))

export function normalizeSeasonRegion(value) {
  return VALID_REGIONS.has(value) ? value : 'india'
}

export function detectSeason(dateInput = new Date(), region = 'india') {
  const date = dateInput instanceof Date ? dateInput : new Date(dateInput)
  const month = Number.isNaN(date.getTime()) ? new Date().getMonth() : date.getMonth()
  const safeRegion = normalizeSeasonRegion(region)

  if (safeRegion === 'india') {
    if (month === 11 || month === 0 || month === 1) return 'winter'
    if (month >= 2 && month <= 4) return 'summer'
    if (month >= 5 && month <= 8) return 'rainy'
    return 'spring'
  }

  if (safeRegion === 'southern_hemisphere') {
    if (month >= 5 && month <= 7) return 'winter'
    if (month >= 8 && month <= 10) return 'spring'
    if (month === 11 || month === 0 || month === 1) return 'summer'
    return 'rainy'
  }

  if (month === 11 || month === 0 || month === 1) return 'winter'
  if (month >= 2 && month <= 4) return 'spring'
  if (month >= 5 && month <= 7) return 'summer'
  return 'rainy'
}

const PARTICLE_COUNTS = Object.freeze({
  winter: 20,
  rainy: 16,
  spring: 10,
  summer: 0,
})

function seededUnit(seed) {
  const x = Math.sin(seed * 12.9898 + 78.233) * 43758.5453
  return x - Math.floor(x)
}

export function generateSeasonParticles(season) {
  const count = PARTICLE_COUNTS[season] || 0
  return Array.from({ length: count }, (_, index) => {
    const r1 = seededUnit(index + 1)
    const r2 = seededUnit((index + 1) * 3)
    const r3 = seededUnit((index + 1) * 7)
    return {
      id: `${season}-p-${index}`,
      left: `${Math.round(r1 * 98 + 1)}%`,
      delay: `${-(r2 * 14).toFixed(2)}s`,
      duration: season === 'rainy'
        ? `${(1.1 + r3 * 0.8).toFixed(2)}s`
        : season === 'spring'
          ? `${(14 + r3 * 8).toFixed(2)}s`
          : `${(11 + r3 * 9).toFixed(2)}s`,
      size: season === 'rainy' ? 1 : Math.round(2 + r2 * 2.4),
      opacity: season === 'rainy' ? +(0.12 + r1 * 0.14).toFixed(2) : +(0.16 + r1 * 0.22).toFixed(2),
      drift: `${Math.round((r2 - 0.5) * 28)}px`,
    }
  })
}
