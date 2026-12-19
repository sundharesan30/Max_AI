import { getPrisma } from '../config/database.js'
import { formatProfilePayload, getOrCreateTopicProfile } from './learningEventService.js'
import { daysBetweenDates } from './analyticsEngine.js'

/**
 * Computes deterministic priority score for an adaptive recommendation (0-100)
 */
export function calculateRecommendationPriority({
  profile,
  nearestExam,
  currentDateStr = new Date().toISOString().slice(0, 10),
}) {
  let examUrgencyScore = 0
  if (nearestExam) {
    const days = daysBetweenDates(currentDateStr, nearestExam.examDate)
    if (days <= 1) examUrgencyScore = 40
    else if (days <= 3) examUrgencyScore = 30
    else if (days <= 7) examUrgencyScore = 20
    else if (days <= 14) examUrgencyScore = 10
  }

  let weaknessScore = 0
  if (profile.state === 'STRUGGLING') weaknessScore = 35
  else if (profile.state === 'LEARNING') weaknessScore = 25
  else if (profile.state === 'DEVELOPING') weaknessScore = 15
  else if (profile.state === 'UNSEEN') weaknessScore = 20

  let retentionScore = 0
  if (profile.retentionRisk === 'HIGH') retentionScore = 25
  else if (profile.retentionRisk === 'MEDIUM') retentionScore = 15

  const difficultyFactor = (profile.difficultyScore / 100) * 10

  const total = examUrgencyScore + weaknessScore + retentionScore + difficultyFactor
  return Math.min(100, Math.max(0, Math.round(total)))
}

/**
 * Determines recommendation type and human-readable explanation
 */
export function buildRecommendation({
  profile,
  nearestExam,
  currentDateStr = new Date().toISOString().slice(0, 10),
}) {
  const priority = calculateRecommendationPriority({ profile, nearestExam, currentDateStr })
  let type = 'PRACTICE_NEEDED'
  let recommendedDifficulty = profile.recommendedDifficulty || 'MEDIUM'
  let recommendedSessionType = profile.recommendedSessionType || 'PRACTICE'
  let recommendedMinutes = 45
  const reasons = []

  if (profile.retentionRisk === 'HIGH') {
    type = 'REVISION_NEEDED'
    recommendedSessionType = 'REVISION'
    recommendedMinutes = 35
    reasons.push('High retention risk due to inactive study interval')
  } else if (profile.state === 'STRUGGLING' || (profile.masteryScore < 35 && profile.attempts > 0)) {
    type = 'WEAK_TOPIC'
    recommendedDifficulty = 'EASY'
    recommendedSessionType = 'LEARNING'
    recommendedMinutes = 45
    reasons.push(`Low mastery (${profile.masteryScore}%) with high user difficulty (${profile.difficultyScore}%)`)
  } else if (profile.masteryScore >= 70 && profile.confidenceScore <= 50 && profile.attempts > 0) {
    type = 'CONFIDENCE_BUILDING'
    recommendedDifficulty = 'MEDIUM'
    recommendedSessionType = 'PRACTICE'
    recommendedMinutes = 30
    reasons.push(`High mastery (${profile.masteryScore}%) but lagging confidence (${profile.confidenceScore}%)`)
  } else if (profile.masteryScore >= 80 && nearestExam && daysBetweenDates(currentDateStr, nearestExam.examDate) <= 7) {
    type = 'MOCK_TEST_READY'
    recommendedDifficulty = 'HARD'
    recommendedSessionType = 'PRACTICE'
    recommendedMinutes = 60
    reasons.push(`Mastery is strong (${profile.masteryScore}%) ahead of upcoming ${nearestExam.title || 'exam'}`)
  } else if (profile.state === 'STRONG' || profile.state === 'MASTERED') {
    type = 'DIFFICULTY_INCREASE'
    recommendedDifficulty = 'HARD'
    recommendedSessionType = 'PRACTICE'
    recommendedMinutes = 40
    reasons.push(`High performance (${profile.accuracy}% accuracy) ready for advanced challenges`)
  } else if (profile.state === 'UNSEEN') {
    type = 'LEARNING_START'
    recommendedDifficulty = 'EASY'
    recommendedSessionType = 'LEARNING'
    recommendedMinutes = 45
    reasons.push('New syllabus unit ready for initial foundational learning')
  } else {
    type = 'PRACTICE_NEEDED'
    recommendedDifficulty = 'MEDIUM'
    recommendedSessionType = 'PRACTICE'
    recommendedMinutes = 45
    reasons.push(`Developing understanding (${profile.masteryScore}% mastery); reinforced practice recommended`)
  }

  if (nearestExam) {
    const days = daysBetweenDates(currentDateStr, nearestExam.examDate)
    if (days <= 3) reasons.push(`Exam in ${days} days`)
  }

  return {
    topicId: profile.topicId,
    topicTitle: profile.topicTitle,
    unit: profile.unit,
    subjectId: profile.subjectId,
    subjectName: profile.subjectName,
    subjectColor: profile.subjectColor,
    type,
    priority,
    masteryScore: profile.masteryScore,
    confidenceScore: profile.confidenceScore,
    difficultyScore: profile.difficultyScore,
    state: profile.state,
    accuracy: profile.accuracy,
    retentionRisk: profile.retentionRisk,
    momentum: profile.momentum,
    recommendedDifficulty,
    recommendedSessionType,
    recommendedMinutes,
    reason: reasons.join(' · '),
  }
}

/**
 * Returns overall dashboard overview with summary metrics and ranked recommendations
 */
export async function getAdaptiveOverview(userId) {
  const prisma = getPrisma()
  const currentDateStr = new Date().toISOString().slice(0, 10)

  // 1. Fetch all syllabus topics and subjects
  const topics = await prisma.syllabusTopic.findMany({
    where: { userId },
    include: { subject: true },
    orderBy: [{ subjectId: 'asc' }, { weightage: 'desc' }],
  })

  // 2. Fetch existing profiles
  const profiles = await prisma.topicLearningProfile.findMany({
    where: { userId },
    include: {
      topic: { include: { subject: true } },
    },
  })

  // 3. Fetch upcoming exams
  const exams = await prisma.exam.findMany({
    where: { userId },
    orderBy: { examDate: 'asc' },
  })
  const upcomingExams = exams.filter((e) => daysBetweenDates(currentDateStr, e.examDate) >= 0)

  const profileMap = new Map(profiles.map((p) => [p.topicId, p]))

  // Ensure every topic has a profile representation
  const formattedProfiles = []
  for (const topic of topics) {
    let profile = profileMap.get(topic.id)
    if (!profile) {
      profile = await getOrCreateTopicProfile(userId, topic.id)
    }
    formattedProfiles.push(formatProfilePayload(profile))
  }

  // 4. Compute distributions and summary
  const totalTopics = formattedProfiles.length
  let totalMastery = 0
  let weakCount = 0
  let developingCount = 0
  let strongCount = 0
  let revisionNeededCount = 0

  const distribution = {
    UNSEEN: 0,
    STRUGGLING: 0,
    LEARNING: 0,
    DEVELOPING: 0,
    STRONG: 0,
    MASTERED: 0,
  }

  const recommendations = []

  formattedProfiles.forEach((p) => {
    totalMastery += p.masteryScore
    if (distribution[p.state] !== undefined) {
      distribution[p.state] += 1
    }

    if (p.state === 'STRUGGLING' || (p.masteryScore < 50 && p.state !== 'UNSEEN')) {
      weakCount += 1
    } else if (p.state === 'LEARNING' || p.state === 'DEVELOPING') {
      developingCount += 1
    } else if (p.state === 'STRONG' || p.state === 'MASTERED') {
      strongCount += 1
    }

    if (p.retentionRisk === 'HIGH' || p.retentionRisk === 'MEDIUM') {
      revisionNeededCount += 1
    }

    const nearestExam = upcomingExams.find((e) => e.subjectId === p.subjectId) || null
    recommendations.push(buildRecommendation({ profile: p, nearestExam, currentDateStr }))
  })

  // Sort recommendations deterministically: highest priority first
  recommendations.sort((a, b) => b.priority - a.priority)

  const averageMastery = totalTopics > 0 ? Math.round(totalMastery / totalTopics) : 0

  // Needs attention: topics with high weakness or high retention risk
  const needsAttention = recommendations.filter(
    (r) => r.type === 'WEAK_TOPIC' || r.type === 'REVISION_NEEDED' || r.state === 'STRUGGLING'
  ).slice(0, 5)

  // Strong areas
  const strongAreas = recommendations.filter(
    (r) => r.state === 'STRONG' || r.state === 'MASTERED' || r.masteryScore >= 75
  ).slice(0, 5)

  return {
    summary: {
      averageMastery,
      totalTopics,
      weakTopicsCount: weakCount,
      developingTopicsCount: developingCount,
      strongTopicsCount: strongCount,
      revisionNeededCount,
      masteryDistribution: distribution,
    },
    recommendations,
    needsAttention,
    strongAreas,
    topics: formattedProfiles,
  }
}
