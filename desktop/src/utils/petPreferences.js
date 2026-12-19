export const PET_CHOICES = Object.freeze([
  { id: 'kavi-adventurer', name: 'Kavi', symbol: '🧭', description: 'Joyful original 3D straw-hat adventurer' },
  { id: 'nila-guide', name: 'Nila', symbol: '👩🏻', description: 'Warm 3D study guide in a blue denim outfit' },
  { id: 'miko-collie', name: 'Miko', symbol: '🐕', description: 'Loyal 3D border collie with lively, intelligent expressions' },
])

const petIds = new Set(PET_CHOICES.map((choice) => choice.id))

export function normalizePetChoice(value) {
  return petIds.has(value) ? value : 'kavi-adventurer'
}
