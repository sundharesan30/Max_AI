import test from 'node:test'
import assert from 'node:assert/strict'
import request from 'supertest'
import { configureTestEnvironment } from '../test-support/setup.js'

configureTestEnvironment()
const { setPrismaForTests } = await import('../src/config/database.js')
const { createAccessToken } = await import('../src/utils/authTokens.js')
const { createApp } = await import('../src/app.js')
const {
  calculateAccuracy,
  calculateMasteryScore,
  calculateConfidenceScore,
  calculateDifficultyScore,
  determineLearningState,
  determineMomentum,
  determineRetentionRisk,
  recommendDifficulty,
  recommendSessionType,
} = await import('../src/services/learnerModelService.js')
const {
  calculateRecommendationPriority,
  buildRecommendation,
} = await import('../src/services/adaptiveRecommendationService.js')
const {
  rankCandidateTopics,
} = await import('../src/services/studyPriorityService.js')
const {
  enhanceRecommendationsWithAi,
} = await import('../src/services/adaptiveAiService.js')

const app = createApp()

test('mastery calculation accurately balances accuracy, practice, consistency, retention, and progress', () => {
  // 1. Unseen topic with no activity must have neutral baseline mastery (0)
  const unseenMastery = calculateMasteryScore({})
  assert.equal(unseenMastery, 0, 'Unseen topic should have 0 mastery')

  // 2. High accuracy, regular study, low decay
  const strongMastery = calculateMasteryScore({
    totalAttempts: 50,
    correctAttempts: 45, // 90% accuracy
    totalStudyMinutes: 120,
    lastActivityDate: new Date().toISOString(),
    revisionCount: 2,
    streak: 4,
  })
  assert.ok(strongMastery >= 80, `Expected strong mastery (>= 80), got ${strongMastery}`)

  // 3. Low accuracy (struggling topic)
  const strugglingMastery = calculateMasteryScore({
    totalAttempts: 30,
    correctAttempts: 10, // 33% accuracy
    totalStudyMinutes: 60,
    lastActivityDate: new Date().toISOString(),
    revisionCount: 0,
    streak: 0,
  })
  assert.ok(strugglingMastery < 40, `Expected struggling mastery (< 40), got ${strugglingMastery}`)
  assert.ok(strongMastery > strugglingMastery)
})

test('unseen topics are not categorized as struggling or penalized as bad at topic', () => {
  const state = determineLearningState({
    totalAttempts: 0,
    totalStudyMinutes: 0,
    lastActivityDate: null,
    masteryScore: 0,
    confidenceScore: 0,
  })
  assert.equal(state, 'UNSEEN', 'Unstudied topic must be classified as UNSEEN, never STRUGGLING')

  const diff = calculateDifficultyScore({
    totalAttempts: 0,
    incorrectAttempts: 0,
    totalStudyMinutes: 0,
    masteryScore: 0,
  })
  assert.equal(diff, 50, 'Unstudied topic must have neutral baseline difficulty (50)')
})

test('confidence tracks separately from mastery and reflects divergence', () => {
  // Case A: High performance but low confidence (e.g. self-assessment = 2/5, streak = 0)
  const lowConfidence = calculateConfidenceScore({
    masteryScore: 80,
    totalAttempts: 20,
    correctAttempts: 18,
    streak: 0,
    selfAssessment: 2,
  })

  // Case B: High confidence with high streak and self-assessment = 5/5
  const highConfidence = calculateConfidenceScore({
    masteryScore: 80,
    totalAttempts: 20,
    correctAttempts: 18,
    streak: 5,
    selfAssessment: 5,
  })

  assert.ok(highConfidence > lowConfidence, 'High self-assessment and streak must yield higher confidence')
  assert.ok(lowConfidence < 65, 'Low self-assessment should temper confidence despite high mastery')
})

test('user difficulty score dynamically rises with error rates and repeated revisions', () => {
  const hardTopicDifficulty = calculateDifficultyScore({
    totalAttempts: 40,
    incorrectAttempts: 25, // 62.5% error rate
    totalStudyMinutes: 180,
    revisionCount: 4,
    masteryScore: 35,
  })

  const easyTopicDifficulty = calculateDifficultyScore({
    totalAttempts: 40,
    incorrectAttempts: 4, // 10% error rate
    totalStudyMinutes: 60,
    revisionCount: 1,
    masteryScore: 88,
  })

  assert.ok(hardTopicDifficulty > 65, `Expected hard difficulty (> 65), got ${hardTopicDifficulty}`)
  assert.ok(easyTopicDifficulty < 35, `Expected easy difficulty (< 35), got ${easyTopicDifficulty}`)
})

test('learning state and momentum boundaries operate deterministically', () => {
  assert.equal(determineLearningState({ totalAttempts: 10, masteryScore: 25 }), 'STRUGGLING')
  assert.equal(determineLearningState({ totalAttempts: 10, masteryScore: 50 }), 'LEARNING')
  assert.equal(determineLearningState({ totalAttempts: 10, masteryScore: 70 }), 'DEVELOPING')
  assert.equal(determineLearningState({ totalAttempts: 10, masteryScore: 85 }), 'STRONG')
  assert.equal(determineLearningState({ totalAttempts: 10, masteryScore: 95 }), 'MASTERED')

  assert.equal(determineMomentum(40, 52), 'IMPROVING')
  assert.equal(determineMomentum(60, 48), 'DECLINING')
  assert.equal(determineMomentum(70, 72), 'STABLE')
})

test('retention risk triggers revision recommendation on decayed topics', () => {
  const today = '2026-09-03'
  const oldDate = '2026-08-10' // 24 days ago

  const risk = determineRetentionRisk(oldDate, 0, today)
  assert.equal(risk, 'HIGH')

  const rec = buildRecommendation({
    profile: {
      topicId: 'top-1',
      topicTitle: 'Graph Theory',
      subjectName: 'DAA',
      subjectColor: '#F43F5E',
      state: 'STRONG',
      masteryScore: 80,
      confidenceScore: 75,
      difficultyScore: 35,
      accuracy: 85,
      retentionRisk: 'HIGH',
      momentum: 'STABLE',
      recommendedDifficulty: 'MEDIUM',
      recommendedSessionType: 'PRACTICE',
    },
    nearestExam: null,
    currentDateStr: today,
  })

  assert.equal(rec.type, 'REVISION_NEEDED')
  assert.equal(rec.recommendedSessionType, 'REVISION')
  assert.match(rec.reason, /retention risk/i)
})

test('Study Planner candidate ranking integrates adaptive learning profile boosts', () => {
  const currentDateStr = '2026-09-03'
  const subjects = [{ id: 'sub-1', name: 'Algorithms', priority: 'HIGH' }]
  const syllabusTopics = [
    { id: 't-struggling', subjectId: 'sub-1', title: 'Dynamic Programming', completed: false, weightage: 2 },
    { id: 't-mastered', subjectId: 'sub-1', title: 'Linear Search', completed: true, weightage: 2 },
  ]
  const exams = []
  const syllabusProgress = [{ subjectId: 'sub-1', completionRate: 50, risk: 'Medium' }]

  const topicLearningProfiles = [
    {
      topicId: 't-struggling',
      masteryScore: 30,
      confidenceScore: 25,
      difficultyScore: 80,
      state: 'STRUGGLING',
      retentionRisk: 'LOW',
      momentum: 'STABLE',
    },
    {
      topicId: 't-mastered',
      masteryScore: 95,
      confidenceScore: 90,
      difficultyScore: 20,
      state: 'MASTERED',
      retentionRisk: 'LOW',
      momentum: 'STABLE',
    },
  ]

  const ranked = rankCandidateTopics({
    subjects,
    syllabusTopics,
    exams,
    syllabusProgress,
    recentStudySessions: [],
    currentDateStr,
    topicLearningProfiles,
  })

  assert.equal(ranked[0].topicId, 't-struggling', 'Struggling topic must be prioritized over mastered topic')
  assert.equal(ranked[0].scores.adaptiveBoost, 15, 'Struggling topic should receive +15 adaptive boost')
  assert.equal(ranked[1].scores.adaptiveBoost, -15, 'Mastered topic with low retention risk should be dampened (-15)')
  assert.match(ranked[0].reason, /Adaptive: Struggling topic/)
})

test('AI recommendation enhancement falls back to deterministic recommendations on failure', async () => {
  const deterministicRecs = [
    {
      topicId: 'top-1',
      topicTitle: 'Dynamic Programming',
      subjectName: 'DAA',
      state: 'STRUGGLING',
      masteryScore: 32,
      recommendedDifficulty: 'EASY',
      recommendedSessionType: 'LEARNING',
      reason: 'Low mastery with high user difficulty',
    },
  ]

  // Without API keys or on network error, gracefully returns deterministic plan
  const result = await enhanceRecommendationsWithAi('user-test-123', deterministicRecs)
  assert.ok(result)
  assert.equal(result.length, 1)
  assert.equal(result[0].topicId, 'top-1')
  assert.equal(result[0].recommendedDifficulty, 'EASY')
})

test('REST API adaptive-learning endpoints require authentication and validate input', async () => {
  // 1. Unauthenticated requests rejected with 401
  await request(app).get('/api/adaptive-learning/profile').expect(401)
  await request(app).post('/api/adaptive-learning/events').send({ topicId: 't1' }).expect(401)

  // 2. Authenticated requests with token
  const token = createAccessToken('user-adaptive-api')

  setPrismaForTests({
    syllabusTopic: {
      async findMany() { return [] },
      async findFirst() { return null },
    },
    topicLearningProfile: {
      async findMany() { return [] },
      async findUnique() { return null },
    },
    exam: {
      async findMany() { return [] },
    },
  })

  const res = await request(app)
    .get('/api/adaptive-learning/profile')
    .set('Authorization', `Bearer ${token}`)
    .expect(200)

  assert.equal(res.body.success, true)
  assert.equal(res.body.data.summary.averageMastery, 0)
  assert.deepEqual(res.body.data.recommendations, [])
})
