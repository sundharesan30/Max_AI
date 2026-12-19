import test from 'node:test'
import assert from 'node:assert/strict'
import request from 'supertest'
import { configureTestEnvironment } from '../test-support/setup.js'

configureTestEnvironment()
const { setPrismaForTests } = await import('../src/config/database.js')
const { createAccessToken } = await import('../src/utils/authTokens.js')
const { createApp } = await import('../src/app.js')
const {
  calculateExamUrgency,
  calculateSyllabusGap,
  calculateAcademicImportance,
  rankCandidateTopics,
} = await import('../src/services/studyPriorityService.js')
const {
  allocateTimeSlots,
  minutesToTimeString,
  parseTimeToMinutes,
} = await import('../src/services/studyAvailabilityService.js')
const {
  generateDeterministicDailyPlan,
  generateDeterministicWeeklyPlan,
  generateDeterministicExamPrepPlan,
} = await import('../src/services/studyPlanEngine.js')
const {
  aiEnhancedPlanSchema,
  enhancePlanWithAi,
} = await import('../src/services/studyPlanAiService.js')
const {
  generateStudyPlan,
  getStudyPlan,
  approveStudyPlan,
  updateStudyPlanItem,
  regenerateStudyPlan,
} = await import('../src/services/studyPlanService.js')

const app = createApp()

test('exam urgency accurately scores upcoming exams and excludes completed exams', () => {
  const today = '2026-09-03'

  // Tomorrow
  const critical = calculateExamUrgency({ examDate: new Date('2026-09-04T09:00:00Z') }, today)
  assert.equal(critical.label, 'CRITICAL')
  assert.equal(critical.score, 100)

  // 3 days away
  const veryHigh = calculateExamUrgency({ examDate: new Date('2026-09-06T09:00:00Z') }, today)
  assert.equal(veryHigh.label, 'VERY_HIGH')
  assert.equal(veryHigh.score, 85)

  // 5 days away
  const high = calculateExamUrgency({ examDate: new Date('2026-09-08T09:00:00Z') }, today)
  assert.equal(high.label, 'HIGH')
  assert.equal(high.score, 70)

  // Past / completed exam
  const past = calculateExamUrgency({ examDate: new Date('2026-08-30T09:00:00Z') }, today)
  assert.equal(past.label, 'COMPLETED')
  assert.equal(past.score, 0)

  // No exam
  const none = calculateExamUrgency(null, today)
  assert.equal(none.label, 'NONE')
  assert.equal(none.score, 0)
})

test('syllabus gap heavily prioritizes uncompleted topics over mastered topics', () => {
  const uncompletedTopic = { id: 't1', title: 'Dynamic Programming', completed: false, weightage: 3 }
  const completedTopic = { id: 't2', title: 'Basic Recursion', completed: true, weightage: 2 }
  const subjectProgress = { completionRate: 35, risk: 'High' }

  const gapUncompleted = calculateSyllabusGap(uncompletedTopic, subjectProgress)
  const gapCompleted = calculateSyllabusGap(completedTopic, subjectProgress)

  assert.ok(gapUncompleted > 80, `Expected high gap for uncompleted topic, got ${gapUncompleted}`)
  assert.ok(gapCompleted <= 40, `Expected low gap for completed topic, got ${gapCompleted}`)
  assert.ok(gapUncompleted > gapCompleted, 'Uncompleted topic must have higher gap score than completed')
})

test('candidate ranking places imminent exams and uncompleted high-weight topics at the top', () => {
  const currentDateStr = '2026-09-03'
  const subjects = [
    { id: 's1', name: 'DAA', priority: 'HIGH', color: '#F43F5E' },
    { id: 's2', name: 'DBMS', priority: 'LOW', color: '#3B82F6' },
  ]
  const syllabusTopics = [
    { id: 't1', subjectId: 's1', title: 'DP Algorithms', completed: false, weightage: 3 },
    { id: 't2', subjectId: 's1', title: 'Intro Recursion', completed: true, weightage: 1 },
    { id: 't3', subjectId: 's2', title: 'SQL Joins', completed: true, weightage: 1 },
  ]
  const exams = [
    { id: 'e1', subjectId: 's1', title: 'DAA Midterm', examDate: new Date('2026-09-06T09:00:00Z') }, // 3 days away
    { id: 'e2', subjectId: 's2', title: 'DBMS Final', examDate: new Date('2026-09-25T09:00:00Z') },  // 22 days away
  ]
  const syllabusProgress = [
    { subjectId: 's1', completionRate: 40, risk: 'High' },
    { subjectId: 's2', completionRate: 90, risk: 'Low' },
  ]

  const ranked = rankCandidateTopics({
    subjects,
    syllabusTopics,
    exams,
    syllabusProgress,
    recentStudySessions: [],
    currentDateStr,
  })

  assert.ok(ranked.length > 0)
  assert.equal(ranked[0].topicId, 't1', 'DP Algorithms (uncompleted DAA topic with exam in 3 days) must be ranked #1')
  assert.equal(ranked[0].priority, 'HIGH')
  assert.ok(ranked[0].priorityScore > ranked[1].priorityScore)
})

test('available time engine enforces strict non-overlapping slots and never exceeds budget', () => {
  const allocated = allocateTimeSlots({
    dateStr: '2026-09-03',
    availableMinutes: 120,
    durationsWithTypes: [
      { type: 'LEARNING', duration: 45 },
      { type: 'PRACTICE', duration: 40 },
      { type: 'REVISION', duration: 30 },
      { type: 'REVIEW', duration: 30 },
    ],
    preferredTime: 'Evening',
  })

  assert.ok(allocated.totalAllocatedMinutes <= 120, 'Total allocated must not exceed 120 mins')
  assert.ok(allocated.slots.length >= 2, 'Should allocate fitting slots')

  // Verify non-overlapping
  for (let i = 0; i < allocated.slots.length - 1; i += 1) {
    const currentEnd = parseTimeToMinutes(allocated.slots[i].endTime)
    const nextStart = parseTimeToMinutes(allocated.slots[i + 1].startTime)
    assert.ok(nextStart >= currentEnd, `Slot ${i + 1} (${nextStart}) must not overlap with Slot ${i} (${currentEnd})`)
  }
})

test('deterministic daily, weekly, and exam prep generators produce structured plans', () => {
  const subjects = [{ id: 's1', name: 'Cloud Computing', priority: 'HIGH' }]
  const syllabusTopics = [
    { id: 't1', subjectId: 's1', title: 'Docker Containers', completed: false, weightage: 3 },
    { id: 't2', subjectId: 's1', title: 'Kubernetes Pods', completed: false, weightage: 2 },
  ]
  const exams = [{ id: 'e1', subjectId: 's1', title: 'Cloud Exam', examDate: new Date('2026-09-08T09:00:00Z') }]
  const syllabusProgress = [{ subjectId: 's1', completionRate: 20, risk: 'High' }]

  // Daily
  const daily = generateDeterministicDailyPlan({
    dateStr: '2026-09-03',
    availableMinutes: 120,
    subjects,
    syllabusTopics,
    exams,
    syllabusProgress,
    recentStudySessions: [],
  })
  assert.equal(daily.mode, 'DAILY')
  assert.ok(daily.items.length > 0)
  assert.ok(daily.totalMinutes <= 120)

  // Weekly
  const weekly = generateDeterministicWeeklyPlan({
    startDateStr: '2026-09-03',
    availableMinutesPerDay: 90,
    subjects,
    syllabusTopics,
    exams,
    syllabusProgress,
    recentStudySessions: [],
  })
  assert.equal(weekly.mode, 'WEEKLY')
  assert.ok(weekly.items.length >= 7)

  // Exam Prep
  const prep = generateDeterministicExamPrepPlan({
    examId: 'e1',
    startDateStr: '2026-09-03',
    availableMinutesPerDay: 120,
    subjects,
    syllabusTopics,
    exams,
    syllabusProgress,
    recentStudySessions: [],
  })
  assert.equal(prep.mode, 'EXAM_PREP')
  assert.equal(prep.targetExamId, 'e1')
  assert.ok(prep.items.some((i) => i.sessionType === 'MOCK_TEST' || i.sessionType === 'REVIEW'))
})

test('aiEnhancedPlanSchema validates valid coaching responses and enhancePlanWithAi falls back safely', async () => {
  const validAiResponse = {
    summary: 'Focused exam countdown covering core containerization principles.',
    items: [
      { index: 0, reason: 'High weightage topic', strategy: 'Build sample Dockerfile', recommendedTechnique: 'Active Recall' },
    ],
  }

  const parseResult = aiEnhancedPlanSchema.safeParse(validAiResponse)
  assert.equal(parseResult.success, true)

  const deterministicPlan = {
    title: 'Daily Plan',
    description: 'Default desc',
    mode: 'DAILY',
    totalMinutes: 60,
    items: [
      { subjectName: 'Cloud', topicTitle: 'Docker', durationMinutes: 60, startTime: '18:00', endTime: '19:00', sessionType: 'LEARNING', reason: 'Default reason' },
    ],
  }

  // Without API keys or on network failure, returns deterministicPlan safely
  const result = await enhancePlanWithAi('test-user', deterministicPlan)
  assert.ok(result)
  assert.equal(result.title, 'Daily Plan')
  assert.equal(result.items.length, 1)
})

test('study plan CRUD, task generation, and user isolation via service layer', async () => {
  const userId = 'user-study-123'
  let savedPlan = null
  let createdTasks = null

  setPrismaForTests({
    subject: {
      async findMany() {
        return [{ id: 'sub-1', name: 'Operating Systems', priority: 'HIGH', color: '#F43F5E' }]
      },
      async findFirst({ where }) {
        if (where.userId === userId) return { id: 'sub-1', name: 'Operating Systems' }
        return null
      },
    },
    syllabusTopic: {
      async findMany() {
        return [{ id: 'top-1', subjectId: 'sub-1', title: 'Virtual Memory', completed: false, weightage: 3 }]
      },
    },
    exam: {
      async findMany() {
        return [{ id: 'ex-1', subjectId: 'sub-1', title: 'OS Exam', examDate: new Date('2026-09-07T09:00:00Z') }]
      },
    },
    studySession: {
      async findMany() {
        return []
      },
    },
    studyPlan: {
      async create({ data }) {
        savedPlan = {
          id: 'plan-xyz',
          userId: data.userId,
          title: data.title,
          description: data.description,
          status: data.status,
          mode: data.mode,
          startDate: data.startDate,
          endDate: data.endDate,
          totalMinutes: data.totalMinutes,
          items: (data.items?.create || []).map((it, idx) => ({
            id: `item-${idx}`,
            studyPlanId: 'plan-xyz',
            userId: data.userId,
            subjectId: it.subjectId,
            topicId: it.topicId,
            scheduledDate: it.scheduledDate,
            startTime: it.startTime,
            endTime: it.endTime,
            durationMinutes: it.durationMinutes,
            sessionType: it.sessionType,
            priority: it.priority,
            reason: it.reason,
            status: it.status,
            subject: { id: 'sub-1', name: 'Operating Systems', color: '#F43F5E' },
            topic: { id: 'top-1', title: 'Virtual Memory', unit: 'Unit 3', completed: false },
          })),
        }
        return savedPlan
      },
      async findFirst({ where }) {
        if (where.userId === userId && (!where.id || where.id === 'plan-xyz')) {
          return savedPlan
        }
        return null
      },
      async update({ data }) {
        savedPlan = { ...savedPlan, ...data }
        return savedPlan
      },
      async delete({ where }) {
        if (where.id === 'plan-xyz') {
          const temp = savedPlan
          savedPlan = null
          return temp
        }
        return null
      },
    },
    studyPlanItem: {
      async findFirst({ where }) {
        if (where.userId === userId && where.id === 'item-0') {
          return { ...savedPlan.items[0], studyPlan: savedPlan }
        }
        return null
      },
      async update({ where, data }) {
        if (where.id === 'item-0') {
          savedPlan.items[0] = { ...savedPlan.items[0], ...data }
          return savedPlan.items[0]
        }
        return null
      },
      async count() {
        return savedPlan.items.filter((i) => i.status === 'PENDING').length
      },
      async deleteMany() {
        return { count: 1 }
      },
    },
    task: {
      async createMany({ data }) {
        createdTasks = data
        return { count: data.length }
      },
    },
    userMemory: {
      async findMany() {
        return []
      },
    },
  })

  // 1. Generate Plan
  const plan = await generateStudyPlan(userId, { mode: 'DAILY', availableMinutesPerDay: 90 })
  assert.equal(plan.status, 'DRAFT')
  assert.equal(plan.userId, userId)
  assert.ok(plan.items.length > 0)

  // 2. User Isolation: Another user cannot view this plan
  await assert.rejects(async () => {
    await getStudyPlan('wrong-user-999', 'plan-xyz')
  }, /not found/i)

  // 3. Approve Plan with Task Creation
  const approved = await approveStudyPlan(userId, 'plan-xyz', { createTasks: true })
  assert.equal(approved.status, 'ACTIVE')
  assert.ok(createdTasks !== null)
  assert.ok(createdTasks.length > 0)
  assert.match(createdTasks[0].title, /Operating Systems/)
  assert.equal(createdTasks[0].category, 'Academic')

  // 4. Update item status
  const updatedItem = await updateStudyPlanItem(userId, 'item-0', { status: 'COMPLETED' })
  assert.equal(updatedItem.status, 'COMPLETED')
})

test('REST API study-plans endpoints enforce JWT authentication and validation', async () => {
  // 1. Unauthenticated request rejected
  const unauthRes = await request(app).get('/api/study-plans')
  assert.equal(unauthRes.status, 401)

  // 2. Authenticated request
  const token = createAccessToken('user-study-api')

  setPrismaForTests({
    studyPlan: {
      async findMany() {
        return []
      },
      async count() {
        return 0
      },
    },
  })

  const res = await request(app)
    .get('/api/study-plans')
    .set('Authorization', `Bearer ${token}`)

  assert.equal(res.status, 200)
  assert.equal(res.body.success, true)
  assert.deepEqual(res.body.data.items, [])
})
