const row = (rowIndex, durations) => Object.freeze({
  row: rowIndex,
  durations: Object.freeze(durations),
})

export const PET_ANIMATION_ROWS = Object.freeze({
  idle: row(0, [280, 110, 110, 140, 140, 320]),
  'running-right': row(1, [120, 120, 120, 120, 120, 120, 120, 220]),
  'running-left': row(2, [120, 120, 120, 120, 120, 120, 120, 220]),
  waving: row(3, [140, 140, 140, 280]),
  jumping: row(4, [140, 140, 140, 140, 280]),
  failed: row(5, [140, 140, 140, 140, 140, 140, 140, 240]),
  waiting: row(6, [150, 150, 150, 150, 150, 260]),
  running: row(7, [120, 120, 120, 120, 120, 220]),
  review: row(8, [150, 150, 150, 150, 150, 280]),
})

export function animationFrameAt(state, elapsedMs) {
  const normalizedState = PET_ANIMATION_ROWS[state] ? state : 'idle'
  const animation = PET_ANIMATION_ROWS[normalizedState]
  const cycleDuration = animation.durations.reduce((total, duration) => total + duration, 0)
  const safeElapsed = Number.isFinite(elapsedMs) ? elapsedMs : 0
  let cycleElapsed = ((safeElapsed % cycleDuration) + cycleDuration) % cycleDuration
  let column = 0

  for (let index = 0; index < animation.durations.length; index += 1) {
    const duration = animation.durations[index]
    if (cycleElapsed < duration) {
      column = index
      break
    }
    cycleElapsed -= duration
  }

  return Object.freeze({
    state: normalizedState,
    row: animation.row,
    column,
    cycleDuration,
  })
}

export function atlasPosition({ row: rowIndex, column }) {
  return Object.freeze({
    x: `${(column / 7) * 100}%`,
    y: `${(rowIndex / 10) * 100}%`,
  })
}
