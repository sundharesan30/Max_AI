export const PET_DRAG_THRESHOLD = 6
export const PET_INTERACTIVE_SELECTOR = '.pet-button, .pet-close, .pet-drag-handle, .pet-mic'

export function movedPastDragThreshold(origin, point, threshold = PET_DRAG_THRESHOLD) {
  if (!origin || !point) return false
  return Math.hypot(point.x - origin.x, point.y - origin.y) >= threshold
}

export function shouldCapturePetMouse(target, dragActive = false) {
  if (dragActive) return true
  return Boolean(target?.closest?.(PET_INTERACTIVE_SELECTOR))
}
