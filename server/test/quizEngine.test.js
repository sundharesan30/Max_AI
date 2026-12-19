import test from 'node:test'
import assert from 'node:assert/strict'
import request from 'supertest'
import { configureTestEnvironment } from '../test-support/setup.js'

configureTestEnvironment()
const { setPrismaForTests } = await import('../src/config/database.js')
const { createAccessToken } = await import('../src/utils/authTokens.js')
const { createApp } = await import('../src/app.js')
const {
  calculateQuestionDistribution,
  generateDeterministicQuestions,
  generateQuizQuestions,
} = await import('../src/services/quizGenerationService.js')
const {
  sanitizeQuizPayload,
  submitQuiz,
  recordAnswer,
} = await import('../src/services/quizService.js')

const app = createApp()

test('adaptive question distribution allocates more questions to struggling topics and adjusts difficulty', () => {
  const topics = [
    { id: 'top-struggling', title: 'Dynamic Programming', subjectId: 'sub-1' },
    { id: 'top-mastered', title: 'Array Traversal', subjectId: 'sub-1' },
  ]

  const profiles = [
    {
      topicId: 'top-struggling',
      state: 'STRUGGLING',
      retentionRisk: 'HIGH',
      masteryScore: 28,
    },
    {
      topicId: 'top-mastered',
      state: 'MASTERED',
      retentionRisk: 'LOW',
      masteryScore: 94,
    },
  ]

  const distribution = calculateQuestionDistribution({
    topics,
    profiles,
    questionCount: 10,
  })

  assert.equal(distribution.length, 10, 'Must produce exact requested question count')

  const strugglingCount = distribution.filter((d) => d.topicId === 'top-struggling').length
  const masteredCount = distribution.filter((d) => d.topicId === 'top-mastered').length

  assert.ok(strugglingCount > masteredCount, `Struggling topic (${strugglingCount}) must receive more questions than mastered topic (${masteredCount})`)

  // Difficulty assignment: struggling should receive EASY, mastered should receive HARD
  const strugglingSample = distribution.find((d) => d.topicId === 'top-struggling')
  assert.equal(strugglingSample.difficulty, 'EASY')

  const masteredSample = distribution.find((d) => d.topicId === 'top-mastered')
  assert.equal(masteredSample.difficulty, 'HARD')
})

test('exam countdown boosts topic representation in EXAM_PREP distribution', () => {
  const topics = [
    { id: 'top-exam', title: 'Graph Algorithms', subjectId: 'sub-exam' },
    { id: 'top-other', title: 'Basic Sorting', subjectId: 'sub-exam' },
  ]

  const profiles = []
  const today = '2026-09-02'
  const urgentExam = { examDate: '2026-09-04' } // 2 days away

  const distribution = calculateQuestionDistribution({
    topics,
    profiles,
    questionCount: 10,
    nearestExam: urgentExam,
    currentDateStr: today,
  })

  assert.equal(distribution.length, 10)
  assert.ok(distribution.some((d) => d.topicId === 'top-exam'))
})

test('deterministic question generator creates grounded questions with 4 unique options and valid correct answer', () => {
  const slots = [
    { topicId: 't1', topicTitle: 'Binary Trees', difficulty: 'EASY' },
    { topicId: 't1', topicTitle: 'Binary Trees', difficulty: 'MEDIUM' },
    { topicId: 't1', topicTitle: 'Binary Trees', difficulty: 'HARD' },
  ]

  const questions = generateDeterministicQuestions(slots, 'Data Structures')
  assert.equal(questions.length, 3)

  for (const q of questions) {
    assert.ok(q.questionText.includes('Binary Trees'))
    assert.equal(q.options.length, 4)
    // 4 unique options
    const uniqueOptions = new Set(q.options)
    assert.equal(uniqueOptions.size, 4)
    // Correct option matches one of the options
    assert.ok(q.options.includes(q.correctOption))
    assert.ok(q.explanation.length > 5)
  }
})

test('safe failure when no verified syllabus study material exists', async () => {
  setPrismaForTests({
    syllabusTopic: {
      async findMany() { return [] },
    },
    exam: {
      async findFirst() { return null },
    },
    subject: {
      async findFirst() { return null },
    },
  })

  await assert.rejects(
    async () => {
      await generateQuizQuestions('user-empty', {
        mode: 'TOPIC_PRACTICE',
        questionCount: 5,
      })
    },
    /Not enough verified study material is available to generate a reliable quiz for this topic\./
  )
})

test('active quiz payload sanitization strips correctOption and explanation to prevent cheating', () => {
  const rawQuiz = {
    id: 'quiz-active-1',
    status: 'IN_PROGRESS',
    mode: 'MOCK_EXAM',
    questions: [
      {
        id: 'q1',
        questionText: 'What is O(log n)?',
        options: ['A', 'B', 'C', 'D'],
        correctOption: 'B',
        explanation: 'Binary search divides the search space in half.',
        difficulty: 'MEDIUM',
      },
    ],
    answers: [],
  }

  // 1. In-progress / Active attempt
  const sanitizedActive = sanitizeQuizPayload(rawQuiz, false)
  assert.equal(sanitizedActive.questions[0].correctOption, undefined, 'Active quiz must strip correctOption')
  assert.equal(sanitizedActive.questions[0].explanation, undefined, 'Active quiz must strip explanation')
  assert.equal(sanitizedActive.questions[0].questionText, 'What is O(log n)?')

  // 2. Completed attempt exposes solutions
  const sanitizedCompleted = sanitizeQuizPayload(rawQuiz, true)
  assert.equal(sanitizedCompleted.questions[0].correctOption, 'B')
  assert.equal(sanitizedCompleted.questions[0].explanation, 'Binary search divides the search space in half.')
})

test('REST API quiz endpoints enforce JWT authentication and validate parameters', async () => {
  // 1. Unauthenticated requests rejected
  await request(app).get('/api/quizzes').expect(401)
  await request(app).post('/api/quizzes/generate').send({}).expect(401)
  await request(app).post('/api/quizzes/dummy-id/submit').expect(401)

  // 2. Authenticated user access with isolation
  const token = createAccessToken('user-quiz-test')

  setPrismaForTests({
    quiz: {
      async count() { return 0 },
      async findMany() { return [] },
      async findFirst() { return null },
    },
  })

  const res = await request(app)
    .get('/api/quizzes')
    .set('Authorization', `Bearer ${token}`)
    .expect(200)

  assert.equal(res.body.success, true)
  assert.deepEqual(res.body.data.items, [])
})

test('server-authoritative scoring accurately calculates correct, incorrect, unanswered, and percentage score', async () => {
  const mockQuiz = {
    id: 'quiz-score-eval',
    userId: 'user-score-eval',
    title: 'Algorithms Midterm Evaluation',
    mode: 'MOCK_EXAM',
    status: 'IN_PROGRESS',
    startedAt: new Date(Date.now() - 15 * 60 * 1000), // 15 mins ago
    questions: [
      { id: 'q1', topicId: 'top-dp', questionText: 'Q1', options: ['A', 'B'], correctOption: 'A', difficulty: 'EASY' },
      { id: 'q2', topicId: 'top-dp', questionText: 'Q2', options: ['A', 'B'], correctOption: 'B', difficulty: 'MEDIUM' },
      { id: 'q3', topicId: 'top-graphs', questionText: 'Q3', options: ['A', 'B'], correctOption: 'A', difficulty: 'HARD' },
      { id: 'q4', topicId: 'top-graphs', questionText: 'Q4', options: ['A', 'B'], correctOption: 'B', difficulty: 'HARD' },
    ],
    answers: [
      { id: 'a1', questionId: 'q1', userId: 'user-score-eval', selectedOption: 'A' }, // Correct
      { id: 'a2', questionId: 'q2', userId: 'user-score-eval', selectedOption: 'A' }, // Incorrect
      // q3 and q4 are unanswered
    ],
  }

  let updatedQuizData = null
  let createdEvents = []

  setPrismaForTests({
    quiz: {
      async findFirst() { return mockQuiz },
      async update({ data }) {
        updatedQuizData = data
        return { ...mockQuiz, ...data }
      },
    },
    quizAnswer: {
      async update() {},
      async create() {},
    },
    learningEvent: {
      async create({ data }) {
        createdEvents.push(data)
        return { id: 'evt-1', ...data }
      },
    },
    topicLearningProfile: {
      async findUnique() { return null },
      async create({ data }) { return { id: 'prof-1', ...data } },
      async update({ data }) { return { id: 'prof-1', ...data } },
    },
  })

  const result = await submitQuiz('user-score-eval', 'quiz-score-eval')

  // 1 out of 4 correct = 25%
  assert.equal(result.score, 25, 'Expected 25% score')
  assert.equal(result.correctCount, 1)
  assert.equal(result.incorrectCount, 1)
  assert.equal(result.unansweredCount, 2)
  assert.equal(result.status, 'COMPLETED')
  assert.equal(result.topicBreakdown.length, 2)

  const dpTopic = result.topicBreakdown.find((t) => t.topicId === 'top-dp')
  assert.equal(dpTopic.total, 2)
  assert.equal(dpTopic.correct, 1)
  assert.equal(dpTopic.accuracy, 50)

  const graphsTopic = result.topicBreakdown.find((t) => t.topicId === 'top-graphs')
  assert.equal(graphsTopic.total, 2)
  assert.equal(graphsTopic.correct, 0)
  assert.equal(graphsTopic.accuracy, 0)
})

test('TOPIC_PRACTICE immediateFeedback exposes solution and explanation per question', async () => {
  const mockQuiz = {
    id: 'quiz-practice-feedback',
    userId: 'user-practice',
    mode: 'TOPIC_PRACTICE',
    status: 'IN_PROGRESS',
  }
  const mockQuestion = {
    id: 'q-prac',
    quizId: 'quiz-practice-feedback',
    questionText: 'What is memoization?',
    options: ['Caching results', 'Random sort', 'Heap alloc', 'None'],
    correctOption: 'Caching results',
    explanation: 'Memoization stores precomputed results to avoid recomputation.',
  }

  setPrismaForTests({
    quiz: {
      async findFirst() { return mockQuiz },
    },
    quizQuestion: {
      async findFirst() { return mockQuestion },
    },
    quizAnswer: {
      async findFirst() { return null },
      async create({ data }) { return { id: 'ans-1', ...data } },
    },
  })

  // Case A: Correct answer selected
  const correctFeedback = await recordAnswer('user-practice', 'quiz-practice-feedback', {
    questionId: 'q-prac',
    selectedOption: 'Caching results',
    immediateFeedback: true,
  })
  assert.equal(correctFeedback.isCorrect, true)
  assert.equal(correctFeedback.correctOption, 'Caching results')
  assert.match(correctFeedback.explanation, /stores precomputed results/)

  // Case B: Wrong answer selected
  const wrongFeedback = await recordAnswer('user-practice', 'quiz-practice-feedback', {
    questionId: 'q-prac',
    selectedOption: 'Random sort',
    immediateFeedback: true,
  })
  assert.equal(wrongFeedback.isCorrect, false)
})

