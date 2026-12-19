import { getPrisma } from '../config/database.js'
import { ApiError } from '../utils/apiError.js'
import { generateQuizQuestions } from './quizGenerationService.js'
import { recordLearningEvent } from './learningEventService.js'

/**
 * Creates a new Quiz and persists questions to PostgreSQL
 */
export async function createQuiz(userId, options) {
  const prisma = getPrisma()

  // 1. Generate quiz structure and questions
  const generated = await generateQuizQuestions(userId, options)

  // 2. Persist Quiz and Questions
  const quiz = await prisma.quiz.create({
    data: {
      userId,
      title: generated.title,
      description: generated.description,
      mode: generated.mode,
      status: 'READY',
      subjectId: generated.subjectId,
      targetExamId: generated.targetExamId,
      questionCount: generated.questionCount,
      durationMinutes: generated.durationMinutes,
      questions: {
        create: generated.questions.map((q, idx) => ({
          topicId: q.topicId,
          questionText: q.questionText,
          difficulty: q.difficulty,
          options: q.options,
          correctOption: q.correctOption,
          explanation: q.explanation,
          sourceMetadata: q.sourceMetadata || null,
          questionOrder: idx + 1,
        })),
      },
    },
    include: {
      subject: true,
      targetExam: true,
      questions: {
        orderBy: { questionOrder: 'asc' },
      },
    },
  })

  return sanitizeQuizPayload(quiz, false)
}

/**
 * Lists user quizzes with pagination and filters
 */
export async function listQuizzes(userId, query = {}) {
  const prisma = getPrisma()
  const { mode, status, subjectId, limit = 20, page = 1 } = query

  const where = { userId }
  if (mode) where.mode = mode
  if (status) where.status = status
  if (subjectId) where.subjectId = subjectId

  const [total, items] = await Promise.all([
    prisma.quiz.count({ where }),
    prisma.quiz.findMany({
      where,
      include: {
        subject: { select: { id: true, name: true, color: true } },
        targetExam: { select: { id: true, title: true, examDate: true } },
      },
      orderBy: { createdAt: 'desc' },
      skip: (Number(page) - 1) * Number(limit),
      take: Number(limit),
    }),
  ])

  return {
    items,
    total,
    page: Number(page),
    limit: Number(limit),
  }
}

/**
 * Retrieves a quiz by ID with security stripping for active attempts
 */
export async function getQuiz(userId, quizId) {
  const prisma = getPrisma()
  const quiz = await prisma.quiz.findFirst({
    where: { id: quizId, userId },
    include: {
      subject: true,
      targetExam: true,
      questions: {
        orderBy: { questionOrder: 'asc' },
        include: { topic: true },
      },
      answers: {
        where: { userId },
      },
    },
  })

  if (!quiz) {
    throw new ApiError('Quiz not found', 404)
  }

  // Server-authoritative timer check: if mock exam expired while IN_PROGRESS, auto-submit
  if (quiz.status === 'IN_PROGRESS' && quiz.durationMinutes && quiz.startedAt) {
    const elapsedMinutes = (Date.now() - new Date(quiz.startedAt).getTime()) / (60 * 1000)
    if (elapsedMinutes > quiz.durationMinutes + 0.5) {
      return submitQuiz(userId, quizId)
    }
  }

  const isCompleted = quiz.status === 'COMPLETED'
  return sanitizeQuizPayload(quiz, isCompleted)
}

/**
 * Starts a quiz and marks status = IN_PROGRESS
 */
export async function startQuiz(userId, quizId) {
  const prisma = getPrisma()
  const quiz = await prisma.quiz.findFirst({
    where: { id: quizId, userId },
    include: {
      questions: { orderBy: { questionOrder: 'asc' } },
    },
  })

  if (!quiz) {
    throw new ApiError('Quiz not found', 404)
  }

  if (quiz.status === 'COMPLETED') {
    throw new ApiError('Quiz has already been completed', 400)
  }

  const now = new Date()
  const updated = await prisma.quiz.update({
    where: { id: quizId },
    data: {
      status: 'IN_PROGRESS',
      startedAt: quiz.startedAt || now,
    },
    include: {
      subject: true,
      targetExam: true,
      questions: { orderBy: { questionOrder: 'asc' } },
      answers: { where: { userId } },
    },
  })

  return sanitizeQuizPayload(updated, false)
}

/**
 * Records or updates an answer for a question
 */
export async function recordAnswer(userId, quizId, { questionId, selectedOption, immediateFeedback = false }) {
  const prisma = getPrisma()
  const quiz = await prisma.quiz.findFirst({
    where: { id: quizId, userId },
  })

  if (!quiz) {
    throw new ApiError('Quiz not found', 404)
  }

  if (quiz.status === 'COMPLETED') {
    throw new ApiError('Cannot submit answers to a completed quiz', 400)
  }

  const question = await prisma.quizQuestion.findFirst({
    where: { id: questionId, quizId },
  })

  if (!question) {
    throw new ApiError('Question not found in this quiz', 404)
  }

  const isCorrect = selectedOption?.trim().toLowerCase() === question.correctOption.trim().toLowerCase()

  const existingAnswer = await prisma.quizAnswer.findFirst({
    where: { quizId, questionId, userId },
  })

  let answer
  if (existingAnswer) {
    answer = await prisma.quizAnswer.update({
      where: { id: existingAnswer.id },
      data: {
        selectedOption,
        isCorrect,
        answeredAt: new Date(),
      },
    })
  } else {
    answer = await prisma.quizAnswer.create({
      data: {
        quizId,
        questionId,
        userId,
        selectedOption,
        isCorrect,
      },
    })
  }

  // Only return correctness and explanation if immediateFeedback was explicitly requested (TOPIC_PRACTICE mode)
  if (immediateFeedback && quiz.mode === 'TOPIC_PRACTICE') {
    return {
      questionId,
      selectedOption,
      isCorrect,
      correctOption: question.correctOption,
      explanation: question.explanation,
    }
  }

  return {
    questionId,
    selectedOption,
    saved: true,
  }
}

/**
 * Evaluates the full quiz, scores answers, logs LearningEvents, and updates Adaptive Profiles
 */
export async function submitQuiz(userId, quizId) {
  const prisma = getPrisma()
  const quiz = await prisma.quiz.findFirst({
    where: { id: quizId, userId },
    include: {
      questions: {
        orderBy: { questionOrder: 'asc' },
        include: { topic: true },
      },
      answers: {
        where: { userId },
      },
    },
  })

  if (!quiz) {
    throw new ApiError('Quiz not found', 404)
  }

  if (quiz.status === 'COMPLETED' && quiz.score !== null) {
    return getQuiz(userId, quizId)
  }

  const now = new Date()
  const startedAt = quiz.startedAt || quiz.createdAt
  const durationSeconds = Math.max(1, Math.round((now.getTime() - new Date(startedAt).getTime()) / 1000))

  const answerMap = new Map(quiz.answers.map((a) => [a.questionId, a]))
  let correctCount = 0
  let incorrectCount = 0
  let unansweredCount = 0

  const topicBreakdown = {}
  const difficultyBreakdown = {
    EASY: { total: 0, correct: 0 },
    MEDIUM: { total: 0, correct: 0 },
    HARD: { total: 0, correct: 0 },
  }

  const evaluatedQuestions = []

  for (const question of quiz.questions) {
    const answer = answerMap.get(question.id)
    const selectedOption = answer?.selectedOption || null
    const hasAnswered = selectedOption !== null && selectedOption !== undefined && selectedOption.trim() !== ''
    const isCorrect = hasAnswered && (selectedOption.trim().toLowerCase() === question.correctOption.trim().toLowerCase())

    if (!hasAnswered) {
      unansweredCount += 1
    } else if (isCorrect) {
      correctCount += 1
    } else {
      incorrectCount += 1
    }

    // Update answer isCorrect in database
    if (answer) {
      await prisma.quizAnswer.update({
        where: { id: answer.id },
        data: { isCorrect },
      })
    } else {
      await prisma.quizAnswer.create({
        data: {
          quizId,
          questionId: question.id,
          userId,
          selectedOption: null,
          isCorrect: false,
        },
      })
    }

    // Difficulty breakdown
    const diff = question.difficulty || 'MEDIUM'
    if (difficultyBreakdown[diff]) {
      difficultyBreakdown[diff].total += 1
      if (isCorrect) difficultyBreakdown[diff].correct += 1
    }

    // Topic breakdown
    const topicId = question.topicId || 'general'
    const topicTitle = question.topic?.title || 'General Topic'
    if (!topicBreakdown[topicId]) {
      topicBreakdown[topicId] = {
        topicId,
        topicTitle,
        total: 0,
        correct: 0,
        incorrect: 0,
      }
    }
    topicBreakdown[topicId].total += 1
    if (isCorrect) topicBreakdown[topicId].correct += 1
    else topicBreakdown[topicId].incorrect += 1

    evaluatedQuestions.push({
      id: question.id,
      questionText: question.questionText,
      options: question.options,
      correctOption: question.correctOption,
      selectedOption,
      isCorrect,
      explanation: question.explanation,
      difficulty: question.difficulty,
      topicId: question.topicId,
      topicTitle,
    })
  }

  const totalQuestions = quiz.questions.length
  const score = totalQuestions > 0 ? Math.round((correctCount / totalQuestions) * 100) : 0

  // 1. Ingest LearningEvents for Adaptive Learning Engine per topic
  for (const [topicId, stats] of Object.entries(topicBreakdown)) {
    if (topicId !== 'general') {
      try {
        await recordLearningEvent(userId, {
          topicId,
          eventKind: 'QUIZ_RESULT',
          totalItems: stats.total,
          correctItems: stats.correct,
          score: Math.round((stats.correct / stats.total) * 100),
          durationMinutes: Math.round(durationSeconds / 60),
          notes: `Completed ${quiz.mode} "${quiz.title}" with score ${stats.correct}/${stats.total}`,
        })
      } catch {
        // Individual topic event logging failure is non-fatal
      }
    }
  }

  // 2. Persist Completed Quiz
  const updatedQuiz = await prisma.quiz.update({
    where: { id: quizId },
    data: {
      status: 'COMPLETED',
      submittedAt: now,
      score,
      correctCount,
      incorrectCount,
      unansweredCount,
      durationSeconds,
      metadata: JSON.stringify({
        topicBreakdown,
        difficultyBreakdown,
      }),
    },
    include: {
      subject: true,
      targetExam: true,
      questions: {
        orderBy: { questionOrder: 'asc' },
        include: { topic: true },
      },
      answers: { where: { userId } },
    },
  })

  return {
    ...updatedQuiz,
    questions: evaluatedQuestions,
    topicBreakdown: Object.values(topicBreakdown).map((t) => ({
      ...t,
      accuracy: Math.round((t.correct / t.total) * 100),
    })),
    difficultyBreakdown,
  }
}

/**
 * Regenerates a targeted practice quiz focusing only on missed questions
 */
export async function regenerateQuizFromMistakes(userId, quizId) {
  const prisma = getPrisma()
  const quiz = await prisma.quiz.findFirst({
    where: { id: quizId, userId },
    include: {
      questions: true,
      answers: { where: { userId } },
    },
  })

  if (!quiz) throw new ApiError('Quiz not found', 404)

  const wrongAnswers = quiz.answers.filter((a) => !a.isCorrect)
  const wrongQuestionIds = new Set(wrongAnswers.map((a) => a.questionId))
  const missedTopics = Array.from(new Set(
    quiz.questions.filter((q) => wrongQuestionIds.has(q.id) && q.topicId).map((q) => q.topicId)
  ))

  if (missedTopics.length === 0) {
    throw new ApiError('No missed topics found in this quiz to regenerate.', 400)
  }

  return createQuiz(userId, {
    mode: 'TOPIC_PRACTICE',
    title: `Mistake Recovery: ${quiz.title}`,
    subjectId: quiz.subjectId,
    topicIds: missedTopics,
    questionCount: Math.min(15, Math.max(5, missedTopics.length * 2)),
  })
}

/**
 * Deletes a quiz and cascades to questions and answers
 */
export async function deleteQuiz(userId, quizId) {
  const prisma = getPrisma()
  const quiz = await prisma.quiz.findFirst({
    where: { id: quizId, userId },
  })

  if (!quiz) throw new ApiError('Quiz not found', 404)

  await prisma.quiz.delete({
    where: { id: quizId },
  })

  return true
}

/**
 * Strips correct answers and explanations while a quiz is in progress
 */
export function sanitizeQuizPayload(quiz, isCompleted = false) {
  if (!quiz) return null

  const answerMap = new Map((quiz.answers || []).map((a) => [a.questionId, a]))

  const questions = (quiz.questions || []).map((q) => {
    const answer = answerMap.get(q.id)
    const base = {
      id: q.id,
      topicId: q.topicId,
      topicTitle: q.topic?.title || null,
      questionText: q.questionText,
      questionType: q.questionType,
      difficulty: q.difficulty,
      options: q.options,
      questionOrder: q.questionOrder,
      selectedOption: answer?.selectedOption || null,
    }

    if (isCompleted) {
      return {
        ...base,
        correctOption: q.correctOption,
        explanation: q.explanation,
        isCorrect: answer?.isCorrect || false,
        sourceMetadata: q.sourceMetadata,
      }
    }

    // While active, hide the correct option and explanation!
    return base
  })

  let parsedMetadata = null
  if (quiz.metadata) {
    try {
      parsedMetadata = typeof quiz.metadata === 'string' ? JSON.parse(quiz.metadata) : quiz.metadata
    } catch {
      parsedMetadata = null
    }
  }

  return {
    id: quiz.id,
    title: quiz.title,
    description: quiz.description,
    mode: quiz.mode,
    status: quiz.status,
    subjectId: quiz.subjectId,
    subjectName: quiz.subject?.name || null,
    subjectColor: quiz.subject?.color || null,
    targetExamId: quiz.targetExamId,
    targetExamTitle: quiz.targetExam?.title || null,
    questionCount: quiz.questionCount,
    durationMinutes: quiz.durationMinutes,
    startedAt: quiz.startedAt,
    submittedAt: quiz.submittedAt,
    score: quiz.score,
    correctCount: quiz.correctCount,
    incorrectCount: quiz.incorrectCount,
    unansweredCount: quiz.unansweredCount,
    durationSeconds: quiz.durationSeconds,
    createdAt: quiz.createdAt,
    updatedAt: quiz.updatedAt,
    questions,
    topicBreakdown: parsedMetadata?.topicBreakdown ? Object.values(parsedMetadata.topicBreakdown) : [],
    difficultyBreakdown: parsedMetadata?.difficultyBreakdown || null,
  }
}
