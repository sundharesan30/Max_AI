/**
 * Default realistic study session durations by type in minutes
 */
export const SESSION_DURATION_DEFAULTS = {
  LEARNING: 45,
  PRACTICE: 40,
  REVISION: 30,
  MOCK_TEST: 60,
  REVIEW: 25,
  BREAK: 10,
}

/**
 * Standard daily study slots
 */
const DEFAULT_STUDY_WINDOWS = [
  { startHour: 9, startMinute: 0, endHour: 12, endMinute: 0, name: 'Morning' },
  { startHour: 14, startMinute: 0, endHour: 17, endMinute: 0, name: 'Afternoon' },
  { startHour: 19, startMinute: 0, endHour: 22, endMinute: 0, name: 'Evening' },
]

/**
 * Formats hours and minutes as "HH:MM"
 */
export function formatTimeSlot(hour, minute) {
  const h = String(hour).padStart(2, '0')
  const m = String(minute).padStart(2, '0')
  return `${h}:${m}`
}

/**
 * Parses "HH:MM" to total minutes from midnight
 */
export function parseTimeToMinutes(timeStr) {
  const [h, m] = (timeStr || '00:00').split(':').map((v) => parseInt(v, 10) || 0)
  return (h * 60) + m
}

/**
 * Formats total minutes from midnight to "HH:MM"
 */
export function minutesToTimeString(totalMinutes) {
  const h = Math.floor(totalMinutes / 60) % 24
  const m = totalMinutes % 60
  return formatTimeSlot(h, m)
}

/**
 * Allocates non-overlapping time blocks for a given list of desired durations
 * ensuring total duration does not exceed availableMinutes.
 */
export function allocateTimeSlots({
  dateStr,
  availableMinutes = 180,
  durationsWithTypes = [],
  preferredTime = 'Evening',
}) {
  const maxMinutes = Math.max(30, Math.min(720, availableMinutes)) // Safe bound 30min to 12h
  const slots = []
  let totalAllocated = 0

  // Choose starting window based on preference
  let currentMinuteCursor = 9 * 60 // 09:00 default
  if (preferredTime.toLowerCase().includes('evening') || preferredTime.toLowerCase().includes('night')) {
    currentMinuteCursor = 18 * 60 // 18:00
  } else if (preferredTime.toLowerCase().includes('afternoon')) {
    currentMinuteCursor = 14 * 60 // 14:00
  }

  for (let i = 0; i < durationsWithTypes.length; i += 1) {
    const item = durationsWithTypes[i]
    const targetDuration = item.duration || SESSION_DURATION_DEFAULTS[item.type] || 45

    if (totalAllocated + targetDuration > maxMinutes) {
      // If we cannot fit the full session, check if remaining time is at least 20 min
      const remainingTime = maxMinutes - totalAllocated
      if (remainingTime >= 20) {
        const startTime = minutesToTimeString(currentMinuteCursor)
        const endTime = minutesToTimeString(currentMinuteCursor + remainingTime)
        slots.push({
          startTime,
          endTime,
          durationMinutes: remainingTime,
          sessionType: item.type || 'REVISION',
        })
        totalAllocated += remainingTime
      }
      break
    }

    const startTime = minutesToTimeString(currentMinuteCursor)
    const endTime = minutesToTimeString(currentMinuteCursor + targetDuration)

    slots.push({
      startTime,
      endTime,
      durationMinutes: targetDuration,
      sessionType: item.type || 'LEARNING',
    })

    totalAllocated += targetDuration
    currentMinuteCursor += targetDuration

    // Insert 10 minute break between intensive study sessions if remaining time allows
    if (i < durationsWithTypes.length - 1 && totalAllocated + 10 < maxMinutes) {
      currentMinuteCursor += 10
    }
  }

  return {
    date: dateStr,
    totalAllocatedMinutes: totalAllocated,
    availableMinutes: maxMinutes,
    slots,
  }
}
