export const THEME_PRESETS = Object.freeze([
  {
    id: 'neural-dark',
    name: 'Neutral Studio (Default)',
    description: 'Minimal near-black and dark charcoal interface with subtle neutral borders.',
    previewClass: 'clean-neutral',
  },
])

export function normalizeThemePreset(value) {
  return value === 'neural-dark' ? 'neural-dark' : 'neural-dark'
}
