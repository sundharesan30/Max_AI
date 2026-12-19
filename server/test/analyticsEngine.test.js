import test from 'node:test'
import assert from 'node:assert/strict'
import {
  daysBetweenDates,
  calculateStudyAnalytics,
  calculateSyllabusProgress,
  analyzeExams,
  calculateHabitAnalytics,
  calculateGoalAnalytics,
  calculateProductivityScore,
  calculateDeadlinePerformance,
  detectRisks,
  generateRecommendations,
  calculateStrengthsAndWeaknesses
} from '../src/services/analyticsEngine.js'

test('daysBetweenDates calculates diff correctly', () => {
  assert.equal(daysBetweenDates('2026-08-01', '2026-08-10'), 9)
  assert.equal(daysBetweenDates('2026-08-10', '2026-08-01'), -9)
  assert.equal(daysBetweenDates('2026-08-01T12:00:00Z', '2026-08-02T02:00:00Z'), 1)
})

test('calculateStudyAnalytics handles empty sessions', () => {
  const stats = calculateStudyAnalytics([], [], ['2026-08-01', '2026-08-02'])
  assert.equal(stats.totalMinutes, 0)
  assert.equal(stats.dailyAverageMinutes, 0)
  assert.equal(stats.studyConsistency, 0)
  assert.equal(stats.numSessions, 0)
  assert.equal(stats.longestDay, null)
})

test('calculateStudyAnalytics computes stats correctly', () => {
  const sessions = [
    { subjectId: 'math', duration: 45, startedAt: new Date('2026-08-01T10:00:00Z') },
    { subjectId: 'math', duration: 65, startedAt: new Date('2026-08-01T15:00:00Z') },
    { subjectId: 'phys', duration: 30, startedAt: new Date('2026-08-02T09:00:00Z') }
  ]
  const subjects = [
    { id: 'math', name: 'Mathematics', color: '#111' },
    { id: 'phys', name: 'Physics', color: '#222' }
  ]
  const dateKeys = ['2026-08-01', '2026-08-02', '2026-08-03']
  const stats = calculateStudyAnalytics(sessions, subjects, dateKeys)

  assert.equal(stats.totalMinutes, 140)
  assert.equal(stats.dailyAverageMinutes, 47)
  assert.equal(stats.studyConsistency, 67) // 2 out of 3 days
  assert.equal(stats.longestDay.date, '2026-08-01')
  assert.equal(stats.longestDay.minutes, 110)
  assert.equal(stats.numSessions, 3)
  assert.equal(stats.avgSessionDuration, 47)
  assert.equal(stats.shortSessions, 0) // <30m is 0 (30 is >=30)
  assert.equal(stats.longSessions, 1) // >=60m is 1 (65m)

  // Subject distribution
  const mathDist = stats.subjectDistribution.find(d => d.subjectId === 'math')
  assert.equal(mathDist.minutes, 110)
  assert.equal(mathDist.percentage, 79)
})

test('calculateSyllabusProgress calculates completed % and estimates risk', () => {
  const subjects = [{ id: 'math', name: 'Mathematics' }]
  const topics = [
    { id: 't1', subjectId: 'math', completed: true },
    { id: 't2', subjectId: 'math', completed: true },
    { id: 't3', subjectId: 'math', completed: false },
    { id: 't4', subjectId: 'math', completed: false }
  ]
  const progress = calculateSyllabusProgress(subjects, topics)
  assert.equal(progress[0].totalTopics, 4)
  assert.equal(progress[0].completedTopics, 2)
  assert.equal(progress[0].completionRate, 50)
  assert.equal(progress[0].risk, 'Medium')
})

test('analyzeExams assigns risk classification and computes readiness', () => {
  const exams = [{ id: 'ex1', title: 'Math Midterm', subjectId: 'math', examDate: '2026-08-10T09:00:00Z' }]
  const subjects = [{ id: 'math', name: 'Mathematics', priority: 'HIGH' }]
  const topics = [
    { id: 't1', subjectId: 'math', completed: true },
    { id: 't2', subjectId: 'math', completed: false }
  ]
  const sessions = [{ subjectId: 'math', duration: 180 }] // 3h studied
  
  // 6 days left (current date Aug 4)
  const analysis = analyzeExams(exams, subjects, topics, sessions, '2026-08-04')
  assert.equal(analysis[0].daysRemaining, 6)
  assert.equal(analysis[0].syllabusCompletion, 50)
  assert.equal(analysis[0].loggedHours, 3.0)
  // Recommended hours = base 15 * (1 - 0.5) * 1.5 (High Priority) = 11.25 -> 11 hours
  assert.ok(analysis[0].recommendedHours > 0)
  assert.equal(analysis[0].riskLevel, 'High Risk') // prep% is 50*0.7 + (3/11)*30 = 35 + 8 = 43% (< 60% with <= 7 days remaining)
  assert.ok(analysis[0].examReadinessScore > 0)
})

test('calculateHabitAnalytics computes streaks and rates', () => {
  const habits = [
    { id: 'h1', name: 'Exercise', frequency: 'DAILY' },
    { id: 'h2', name: 'Read', frequency: 'SELECTED_DAYS', selectedDays: [1, 2, 3, 4, 5] } // weekdays
  ]
  const completions = [
    { habitId: 'h1', date: new Date('2026-08-03T00:00:00Z') }, // Mon
    { habitId: 'h1', date: new Date('2026-08-04T00:00:00Z') }, // Tue
    { habitId: 'h2', date: new Date('2026-08-03T00:00:00Z') }  // Mon
  ]
  const dateKeys = ['2026-08-03', '2026-08-04'] // Mon, Tue
  const stats = calculateHabitAnalytics(habits, completions, dateKeys, '2026-08-04')

  assert.equal(stats.completionRate, 75) // 3 completions out of 4 scheduled instances (h1 scheduled 2, h2 scheduled 2)
  assert.equal(stats.longestStreak, 2)
  assert.equal(stats.activeStreaks, 1)
})

test('calculateGoalAnalytics rates completion', () => {
  const goals = [
    { id: 'g1', completed: true, category: 'Academic' },
    { id: 'g2', completed: false, category: 'Academic' },
    { id: 'g3', completed: true, category: 'Personal' }
  ]
  const stats = calculateGoalAnalytics(goals)
  assert.equal(stats.completionRate, 67)
  assert.equal(stats.completedCount, 2)
  assert.equal(stats.academicRate, 50)
  assert.equal(stats.personalRate, 100)
})

test('calculateProductivityScore weights factors correctly', () => {
  const scoreData = calculateProductivityScore(80, 70, 90, 60, 100)
  // Weighted: 80 * 0.25 (20) + 70 * 0.25 (17.5) + 90 * 0.20 (18) + 60 * 0.20 (12) + 100 * 0.10 (10) = 77.5 -> 78
  assert.equal(scoreData.score, 78)
})

test('detectRisks returns relevant alerts', () => {
  const exams = [{ subjectId: 'math', subjectName: 'Math', daysRemaining: 2, syllabusCompletion: 20, loggedHours: 1, recommendedHours: 15, riskLevel: 'Critical', examDate: '2026-08-06T00:00:00Z' }]
  const goalStats = { totalCount: 10, completionRate: 30, completedCount: 3 }
  const habitStats = { completionRate: 70 }
  const studyStats = { numSessions: 5, studyConsistency: 20 }
  
  const risks = detectRisks(exams, goalStats, habitStats, studyStats, [], '2026-08-04')
  assert.ok(risks.some(r => r.type === 'Exam Risk'))
  assert.ok(risks.some(r => r.type === 'Goal Risk'))
  assert.ok(risks.some(r => r.type === 'Study Risk'))
})
