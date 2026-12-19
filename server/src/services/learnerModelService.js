import { daysBetweenDates } from './analyticsEngine.js'

/**
 * Calculates deterministic topic accuracy from attempts (0-100)
 */
export function calculateAccuracy(correctAttempts, totalAttempts) {
  if (!totalAttempts || totalAttempts <= 0) return 0
  return Math.min(100, Math.max(0, Math.round((correctAttempts / totalAttempts) * 100)))
}

/**
 * Estimates study time progress toward benchmark (e.g. 120 minutes target per topic)
 */
export function calculateStudyProgress(totalStudyMinutes, benchmarkMinutes = 120) {
  if (!totalStudyMinutes || totalStudyMinutes <= 0) return 0
  return Math.min(100, Math.max(0, Math.round((totalStudyMinutes / benchmarkMinutes) * 100)))
}

/**
 * Estimates retention factor based on days since last studied / practiced and revision count
 */
export function calculateRetentionFactor(lastActivityDate, revisionCount = 0, currentDateStr = new Date().toISOString().slice(0, 10)) {
  if (!lastActivityDate) return 50
  const daysSince = Math.max(0, daysBetweenDates(lastActivityDate, currentDateStr))

  // Revisions buffer memory decay
  const effectiveDays = Math.max(0, daysSince - (revisionCount * 3))

  if (effectiveDays <= 3) return 100
  if (effectiveDays <= 7) return 85
  if (effectiveDays <= 14) return 65
  if (effectiveDays <= 21) return 40
  return 20
}

/**
 * Estimates consistency based on current streak
 */
export function calculateConsistency(streak = 0) {
  if (streak <= 0) return 15
  if (streak === 1) return 40
  if (streak === 2) return 60
  if (streak >= 3 && streak < 5) return 80
  return 100
}

/**
 * Calculates deterministic mastery score (0-100)
 */
export function calculateMasteryScore({
  totalAttempts = 0,
  correctAttempts = 0,
  totalStudyMinutes = 0,
  lastActivityDate = null,
  revisionCount = 0,
  streak = 0,
  currentDateStr = new Date().toISOString().slice(0, 10),
}) {
  // If no activity at all, baseline is 0 (UNSEEN state)
  if (totalAttempts === 0 && totalStudyMinutes === 0 && !lastActivityDate) {
    return 0
  }

  const accuracy = totalAttempts > 0
    ? calculateAccuracy(correctAttempts, totalAttempts)
    : Math.min(60, 20 + Math.round(totalStudyMinutes / 4)) // Initial study without practice yet

  const practiceScore = totalAttempts >= 10
    ? accuracy
    : Math.round((accuracy * (totalAttempts / 10)) + (50 * (1 - (totalAttempts / 10))))

  const consistency = calculateConsistency(streak)
  const retention = calculateRetentionFactor(lastActivityDate, revisionCount, currentDateStr)
  const studyProgress = calculateStudyProgress(totalStudyMinutes)

  const rawMastery =
    (accuracy * 0.45) +
    (practiceScore * 0.20) +
    (consistency * 0.15) +
    (retention * 0.10) +
    (studyProgress * 0.10)

  return Math.min(100, Math.max(0, Math.round(rawMastery)))
}

/**
 * Calculates confidence score (0-100)
 */
export function calculateConfidenceScore({
  masteryScore = 0,
  totalAttempts = 0,
  correctAttempts = 0,
  streak = 0,
  selfAssessment = null, // Optional 1-5 rating
}) {
  if (totalAttempts === 0 && !selfAssessment) {
    return 0
  }

  const accuracy = calculateAccuracy(correctAttempts, totalAttempts)
  const streakBoost = Math.min(25, streak * 5)
  const performanceFactor = (accuracy * 0.6) + (masteryScore * 0.4)

  let baseConfidence = performanceFactor * 0.75 + streakBoost

  // If user provided a self-assessment (1-5 scale)
  if (selfAssessment && typeof selfAssessment === 'number') {
    const assessmentPct = Math.min(100, Math.max(0, (selfAssessment / 5) * 100))
    baseConfidence = (baseConfidence * 0.6) + (assessmentPct * 0.4)
  }

  return Math.min(100, Math.max(0, Math.round(baseConfidence)))
}

/**
 * Calculates user-specific difficulty score (0-100)
 */
export function calculateDifficultyScore({
  totalAttempts = 0,
  incorrectAttempts = 0,
  totalStudyMinutes = 0,
  revisionCount = 0,
  masteryScore = 0,
}) {
  // Neutral baseline difficulty
  if (totalAttempts === 0 && totalStudyMinutes === 0) {
    return 50
  }

  const errorRate = totalAttempts > 0 ? (incorrectAttempts / totalAttempts) * 100 : 40
  const highEffortLowMastery = (totalStudyMinutes > 120 && masteryScore < 50) ? 25 : 0
  const heavyRevisionNeed = revisionCount > 3 && masteryScore < 65 ? 15 : 0

  const rawDifficulty = (errorRate * 0.6) + ((100 - masteryScore) * 0.25) + highEffortLowMastery + heavyRevisionNeed

  return Math.min(100, Math.max(0, Math.round(rawDifficulty)))
}

/**
 * Classifies topic into a learning state
 */
export function determineLearningState({
  totalAttempts = 0,
  totalStudyMinutes = 0,
  lastActivityDate = null,
  masteryScore = 0,
  confidenceScore = 0,
}) {
  if (totalAttempts === 0 && totalStudyMinutes === 0 && !lastActivityDate) {
    return 'UNSEEN'
  }

  if (masteryScore < 35) return 'STRUGGLING'
  if (masteryScore < 60) return 'LEARNING'
  if (masteryScore < 75) return 'DEVELOPING'
  if (masteryScore < 90) return 'STRONG'
  return 'MASTERED'
}

/**
 * Computes momentum based on previous and current mastery
 */
export function determineMomentum(previousMastery, currentMastery) {
  if (typeof previousMastery !== 'number' || previousMastery <= 0) {
    return 'STABLE'
  }
  const delta = currentMastery - previousMastery
  if (delta >= 5) return 'IMPROVING'
  if (delta <= -5) return 'DECLINING'
  return 'STABLE'
}

/**
 * Computes retention risk (LOW, MEDIUM, HIGH)
 */
export function determineRetentionRisk(lastActivityDate, revisionCount = 0, currentDateStr = new Date().toISOString().slice(0, 10)) {
  if (!lastActivityDate) return 'LOW'

  const daysSince = Math.max(0, daysBetweenDates(lastActivityDate, currentDateStr))
  const bufferedDays = Math.max(0, daysSince - (revisionCount * 3))

  if (bufferedDays >= 14) return 'HIGH'
  if (bufferedDays >= 7) return 'MEDIUM'
  return 'LOW'
}

/**
 * Recommends adaptive difficulty level
 */
export function recommendDifficulty(masteryScore) {
  if (masteryScore < 35) return 'EASY'
  if (masteryScore < 60) return 'EASY_MEDIUM'
  if (masteryScore < 75) return 'MEDIUM'
  if (masteryScore < 90) return 'MEDIUM_HARD'
  return 'HARD'
}

/**
 * Recommends session type
 */
export function recommendSessionType({
  state,
  retentionRisk,
  masteryScore,
}) {
  if (retentionRisk === 'HIGH') return 'REVISION'
  if (state === 'UNSEEN' || state === 'STRUGGLING') return 'LEARNING'
  if (state === 'LEARNING' || state === 'DEVELOPING') return 'PRACTICE'
  if (state === 'STRONG') return 'PRACTICE'
  return 'REVISION'
}
