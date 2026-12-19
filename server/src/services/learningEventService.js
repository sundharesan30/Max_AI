import { getPrisma } from '../config/database.js'
import {
  calculateMasteryScore,
  calculateConfidenceScore,
  calculateDifficultyScore,
  determineLearningState,
  determineMomentum,
  determineRetentionRisk,
  recommendDifficulty,
  recommendSessionType,
} from './learnerModelService.js'

/**
 * Gets or initializes a TopicLearningProfile for a given user and topic
 */
export async function getOrCreateTopicProfile(userId, topicId) {
  const prisma = getPrisma()

  let profile = await prisma.topicLearningProfile.findUnique({
    where: {
      userId_topicId: { userId, topicId },
    },
    include: {
      topic: {
        include: { subject: true },
      },
    },
  })

  if (!profile) {
    // Check that topic exists and belongs to user
    const topic = await prisma.syllabusTopic.findFirst({
      where: { id: topicId, userId },
      include: { subject: true },
    })
    if (!topic) {
      const error = new Error('Topic not found')
      error.statusCode = 404
      throw error
    }

    profile = await prisma.topicLearningProfile.create({
      data: {
        userId,
        topicId,
        masteryScore: 0,
        confidenceScore: 0,
        difficultyScore: 50,
        state: 'UNSEEN',
        attempts: 0,
        correctAttempts: 0,
        incorrectAttempts: 0,
        totalStudyMinutes: 0,
        revisionCount: 0,
        streak: 0,
        previousMastery: 0,
        momentum: 'STABLE',
        retentionRisk: 'LOW',
      },
      include: {
        topic: {
          include: { subject: true },
        },
      },
    })
  }

  return profile
}

/**
 * Records a learning event and immediately updates the topic profile
 */
export async function recordLearningEvent(userId, {
  topicId,
  eventKind,
  durationMinutes = 0,
  totalItems = 0,
  correctItems = 0,
  score = null,
  notes = null,
  metadata = null,
  selfAssessment = null,
}) {
  const prisma = getPrisma()
  const profile = await getOrCreateTopicProfile(userId, topicId)

  const now = new Date()
  let attempts = profile.attempts
  let correctAttempts = profile.correctAttempts
  let incorrectAttempts = profile.incorrectAttempts
  let totalStudyMinutes = profile.totalStudyMinutes + (durationMinutes || 0)
  let revisionCount = profile.revisionCount
  let streak = profile.streak
  let lastStudiedAt = profile.lastStudiedAt
  let lastPracticedAt = profile.lastPracticedAt
  let lastAssessedAt = profile.lastAssessedAt

  if (eventKind === 'STUDY_COMPLETED') {
    lastStudiedAt = now
  } else if (eventKind === 'PRACTICE_ATTEMPT' || eventKind === 'QUIZ_RESULT') {
    attempts += (totalItems || 0)
    correctAttempts += (correctItems || 0)
    const incorrect = Math.max(0, (totalItems || 0) - (correctItems || 0))
    incorrectAttempts += incorrect
    lastPracticedAt = now
    
    // Streak logic: >= 70% correct extends streak, < 50% breaks it
    if (totalItems > 0) {
      const acc = correctItems / totalItems
      if (acc >= 0.70) streak += 1
      else if (acc < 0.50) streak = 0
    }
  } else if (eventKind === 'REVISION_COMPLETED') {
    revisionCount += 1
    lastStudiedAt = now
  } else if (eventKind === 'SELF_ASSESSMENT') {
    lastAssessedAt = now
  } else if (eventKind === 'TUTOR_SESSION') {
    lastStudiedAt = now
    totalStudyMinutes += (durationMinutes || 0)
  }

  const lastActivityDate = lastPracticedAt || lastStudiedAt || now
  const currentDateStr = now.toISOString().slice(0, 10)

  const newMastery = calculateMasteryScore({
    totalAttempts: attempts,
    correctAttempts,
    totalStudyMinutes,
    lastActivityDate,
    revisionCount,
    streak,
    currentDateStr,
  })

  const newConfidence = calculateConfidenceScore({
    masteryScore: newMastery,
    totalAttempts: attempts,
    correctAttempts,
    streak,
    selfAssessment,
  })

  const newDifficulty = calculateDifficultyScore({
    totalAttempts: attempts,
    incorrectAttempts,
    totalStudyMinutes,
    revisionCount,
    masteryScore: newMastery,
  })

  const newState = determineLearningState({
    totalAttempts: attempts,
    totalStudyMinutes,
    lastActivityDate,
    masteryScore: newMastery,
    confidenceScore: newConfidence,
  })

  const newMomentum = determineMomentum(profile.masteryScore, newMastery)
  const newRetentionRisk = determineRetentionRisk(lastActivityDate, revisionCount, currentDateStr)

  // 1. Create the LearningEvent
  const event = await prisma.learningEvent.create({
    data: {
      userId,
      topicId,
      profileId: profile.id,
      eventKind,
      durationMinutes: durationMinutes || 0,
      totalItems: totalItems || 0,
      correctItems: correctItems || 0,
      score: score !== null && score !== undefined ? Number(score) : null,
      notes: notes || null,
      metadata: metadata ? (typeof metadata === 'string' ? metadata : JSON.stringify(metadata)) : null,
      createdAt: now,
    },
  })

  // 2. Update the TopicLearningProfile
  const updatedProfile = await prisma.topicLearningProfile.update({
    where: { id: profile.id },
    data: {
      masteryScore: newMastery,
      confidenceScore: newConfidence,
      difficultyScore: newDifficulty,
      state: newState,
      attempts,
      correctAttempts,
      incorrectAttempts,
      totalStudyMinutes,
      revisionCount,
      streak,
      previousMastery: profile.masteryScore,
      momentum: newMomentum,
      retentionRisk: newRetentionRisk,
      lastStudiedAt,
      lastPracticedAt,
      lastAssessedAt,
      updatedAt: now,
    },
    include: {
      topic: {
        include: { subject: true },
      },
    },
  })

  return {
    event,
    profile: formatProfilePayload(updatedProfile),
  }
}

/**
 * Recalculates all profiles for a given user from their syllabus topics and sessions/events
 */
export async function recalculateAllUserProfiles(userId) {
  const prisma = getPrisma()
  const topics = await prisma.syllabusTopic.findMany({
    where: { userId },
    include: { subject: true },
  })

  const results = []
  for (const topic of topics) {
    const profile = await getOrCreateTopicProfile(userId, topic.id)
    results.push(formatProfilePayload(profile))
  }

  return results
}

/**
 * Formats a raw TopicLearningProfile for API responses
 */
export function formatProfilePayload(profile) {
  if (!profile) return null

  const accuracy = profile.attempts > 0
    ? Math.round((profile.correctAttempts / profile.attempts) * 100)
    : 0

  return {
    id: profile.id,
    topicId: profile.topicId,
    topicTitle: profile.topic?.title || 'Unknown Topic',
    unit: profile.topic?.unit || null,
    subjectId: profile.topic?.subjectId || profile.topic?.subject?.id || null,
    subjectName: profile.topic?.subject?.name || 'Unknown Subject',
    subjectColor: profile.topic?.subject?.color || '#F43F5E',
    masteryScore: profile.masteryScore,
    confidenceScore: profile.confidenceScore,
    difficultyScore: profile.difficultyScore,
    state: profile.state,
    attempts: profile.attempts,
    correctAttempts: profile.correctAttempts,
    incorrectAttempts: profile.incorrectAttempts,
    accuracy,
    totalStudyMinutes: profile.totalStudyMinutes,
    revisionCount: profile.revisionCount,
    streak: profile.streak,
    momentum: profile.momentum,
    retentionRisk: profile.retentionRisk,
    recommendedDifficulty: recommendDifficulty(profile.masteryScore),
    recommendedSessionType: recommendSessionType({
      state: profile.state,
      retentionRisk: profile.retentionRisk,
      masteryScore: profile.masteryScore,
    }),
    lastStudiedAt: profile.lastStudiedAt,
    lastPracticedAt: profile.lastPracticedAt,
    lastAssessedAt: profile.lastAssessedAt,
    updatedAt: profile.updatedAt,
  }
}
