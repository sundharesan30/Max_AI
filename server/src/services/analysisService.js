import { getPrisma } from '../config/database.js'
import { getEnv } from '../config/env.js'
import { getUserProfile } from './userService.js'
import { dateKeyInZone, dayRangeUtc, zonedDateTimeToUtc } from '../utils/timeZone.js'
import {
  calculateStudyAnalytics,
  calculateSyllabusProgress,
  analyzeExams,
  calculateHabitAnalytics,
  calculateGoalAnalytics,
  calculateProductivityScore,
  calculateDeadlinePerformance,
  detectRisks,
  generateRecommendations,
  calculateStrengthsAndWeaknesses,
  daysBetweenDates
} from './analyticsEngine.js'
import { assistantProviderConfig } from './assistantService.js'
import OpenAI from 'openai'
import { ApiError } from '../utils/apiError.js'

/**
 * Returns an array of YYYY-MM-DD keys for the given range of days ending on today
 */
function getHistoricalDateKeys(count, todayKey) {
  return Array.from({ length: count }, (_, index) => {
    const date = new Date(`${todayKey}T12:00:00Z`)
    date.setUTCDate(date.getUTCDate() + index - count + 1)
    return date.toISOString().slice(0, 10)
  })
}

/**
 * Returns an array of YYYY-MM-DD keys between custom start and end dates (inclusive)
 */
function getCustomDateKeys(startStr, endStr) {
  const keys = []
  let current = new Date(`${startStr}T12:00:00Z`)
  const end = new Date(`${endStr}T12:00:00Z`)
  
  // Cap at 180 days to avoid performance issues
  const maxDays = 180
  let iterations = 0

  while (current <= end && iterations < maxDays) {
    keys.push(current.toISOString().slice(0, 10))
    current.setUTCDate(current.getUTCDate() + 1)
    iterations++
  }
  return keys
}

/**
 * Main service to calculate deterministic analytics data and compile context
 */
export async function getAnalysisReport(userId, period = 'week', customStart = null, customEnd = null) {
  const prisma = getPrisma()
  const user = await getUserProfile(userId)
  const todayKey = dateKeyInZone(new Date(), user.timeZone)

  // 1. Resolve date keys for current period
  let dateKeys = []
  if (period === 'today') {
    dateKeys = [todayKey]
  } else if (period === 'week') {
    dateKeys = getHistoricalDateKeys(7, todayKey)
  } else if (period === 'month') {
    dateKeys = getHistoricalDateKeys(30, todayKey)
  } else if (period === 'semester') {
    dateKeys = getHistoricalDateKeys(120, todayKey)
  } else if (period === 'custom' && customStart && customEnd) {
    dateKeys = getCustomDateKeys(customStart, customEnd)
  } else {
    // default to week
    dateKeys = getHistoricalDateKeys(7, todayKey)
  }

  if (dateKeys.length === 0) {
    dateKeys = [todayKey]
  }

  // 2. Resolve date keys for previous period (for trend analysis)
  const numDays = dateKeys.length
  const firstDay = dateKeys[0]
  const prevPeriodEnd = new Date(`${firstDay}T12:00:00Z`)
  prevPeriodEnd.setUTCDate(prevPeriodEnd.getUTCDate() - 1)
  const prevPeriodEndKey = prevPeriodEnd.toISOString().slice(0, 10)
  const previousDateKeys = getHistoricalDateKeys(numDays, prevPeriodEndKey)

  // 3. Fetch data across both periods
  const currentStartUtc = dayRangeUtc(dateKeys[0], user.timeZone).start
  const currentEndUtc = dayRangeUtc(dateKeys[dateKeys.length - 1], user.timeZone).end
  const previousStartUtc = dayRangeUtc(previousDateKeys[0], user.timeZone).start
  const previousEndUtc = dayRangeUtc(previousDateKeys[previousDateKeys.length - 1], user.timeZone).end

  const [
    subjects,
    exams,
    syllabusTopics,
    currentStudySessions,
    previousStudySessions,
    currentGoals,
    previousGoals,
    tasks,
    habits,
    currentHabitCompletions,
    previousHabitCompletions
  ] = await Promise.all([
    // Subjects
    prisma.subject.findMany({ where: { userId } }),
    // Exams
    prisma.exam.findMany({ where: { userId } }),
    // Syllabus Topics
    prisma.syllabusTopic.findMany({ where: { userId } }),
    // Study sessions current
    prisma.studySession.findMany({ where: { userId, startedAt: { gte: currentStartUtc, lt: currentEndUtc } } }),
    // Study sessions previous
    prisma.studySession.findMany({ where: { userId, startedAt: { gte: previousStartUtc, lt: previousEndUtc } } }),
    // Goals current
    prisma.dailyGoal.findMany({ where: { userId, date: { gte: new Date(`${dateKeys[0]}T00:00:00Z`), lte: new Date(`${dateKeys[dateKeys.length - 1]}T23:59:59Z`) } } }),
    // Goals previous
    prisma.dailyGoal.findMany({ where: { userId, date: { gte: new Date(`${previousDateKeys[0]}T00:00:00Z`), lte: new Date(`${previousDateKeys[previousDateKeys.length - 1]}T23:59:59Z`) } } }),
    // Tasks (for deadline and task completion statistics)
    prisma.task.findMany({ where: { userId } }),
    // Habits
    prisma.habit.findMany({ where: { userId } }),
    // Habit completions current
    prisma.habitCompletion.findMany({
      where: {
        habit: { userId },
        date: { gte: new Date(`${dateKeys[0]}T00:00:00Z`), lte: new Date(`${dateKeys[dateKeys.length - 1]}T23:59:59Z`) }
      }
    }),
    // Habit completions previous
    prisma.habitCompletion.findMany({
      where: {
        habit: { userId },
        date: { gte: new Date(`${previousDateKeys[0]}T00:00:00Z`), lte: new Date(`${previousDateKeys[previousDateKeys.length - 1]}T23:59:59Z`) }
      }
    })
  ])

  // 4. Calculate metrics for current period
  const studyAnalytics = calculateStudyAnalytics(currentStudySessions, subjects, dateKeys)
  const syllabusProgress = calculateSyllabusProgress(subjects, syllabusTopics)
  const examsAnalysis = analyzeExams(exams, subjects, syllabusTopics, currentStudySessions, todayKey)
  const habitAnalytics = calculateHabitAnalytics(habits, currentHabitCompletions, dateKeys, todayKey)
  const goalAnalytics = calculateGoalAnalytics(currentGoals)
  const deadlinePerformance = calculateDeadlinePerformance(tasks, todayKey)

  // Task completion calculation (current period)
  const tasksCreatedInPeriod = tasks.filter(t => new Date(t.createdAt) >= currentStartUtc && new Date(t.createdAt) < currentEndUtc)
  const tasksCompletedInPeriod = tasks.filter(t => t.completed && t.completedAt && new Date(t.completedAt) >= currentStartUtc && new Date(t.completedAt) < currentEndUtc)
  const taskCompletionRate = tasksCreatedInPeriod.length > 0
    ? Math.round((tasksCompletedInPeriod.length / tasksCreatedInPeriod.length) * 100)
    : 100 // default to 100 if no tasks created

  const productivityAnalysis = calculateProductivityScore(
    goalAnalytics.completionRate,
    taskCompletionRate,
    studyAnalytics.studyConsistency,
    habitAnalytics.completionRate,
    deadlinePerformance
  )

  if (currentGoals.length === 0 && tasks.length === 0 && currentStudySessions.length === 0 && habits.length === 0) {
    productivityAnalysis.score = 100
    productivityAnalysis.breakdown.goals = 100
    productivityAnalysis.breakdown.tasks = 100
    productivityAnalysis.breakdown.study = 100
    productivityAnalysis.breakdown.habits = 100
    productivityAnalysis.breakdown.deadlines = 100
  }

  const risks = detectRisks(examsAnalysis, goalAnalytics, habitAnalytics, studyAnalytics, tasks, todayKey)
  const recommendations = generateRecommendations(examsAnalysis, risks, goalAnalytics, studyAnalytics, tasks, todayKey)
  const { strengths, weaknesses } = calculateStrengthsAndWeaknesses(studyAnalytics, habitAnalytics, goalAnalytics, examsAnalysis)

  // 5. Calculate metrics for previous period (for trend calculation)
  const prevStudyAnalytics = calculateStudyAnalytics(previousStudySessions, subjects, previousDateKeys)
  const prevGoalAnalytics = calculateGoalAnalytics(previousGoals)
  const prevHabitAnalytics = calculateHabitAnalytics(habits, previousHabitCompletions, previousDateKeys, prevPeriodEndKey)
  
  const prevTasksCreated = tasks.filter(t => new Date(t.createdAt) >= previousStartUtc && new Date(t.createdAt) < previousEndUtc)
  const prevTasksCompleted = tasks.filter(t => t.completed && t.completedAt && new Date(t.completedAt) >= previousStartUtc && new Date(t.completedAt) < previousEndUtc)
  const prevTaskCompletionRate = prevTasksCreated.length > 0 ? Math.round((prevTasksCompleted.length / prevTasksCreated.length) * 100) : 100

  const prevProductivity = calculateProductivityScore(
    prevGoalAnalytics.completionRate,
    prevTaskCompletionRate,
    prevStudyAnalytics.studyConsistency,
    prevHabitAnalytics.completionRate,
    calculateDeadlinePerformance(tasks, prevPeriodEndKey)
  )

  // Helper to determine trend status
  const getTrend = (curr, prev, threshold = 2) => {
    const diff = curr - prev
    if (Math.abs(diff) <= threshold) return 'stable'
    return diff > 0 ? 'improved' : 'declined'
  }

  const trends = {
    studyTime: {
      current: studyAnalytics.totalMinutes,
      previous: prevStudyAnalytics.totalMinutes,
      trend: getTrend(studyAnalytics.totalMinutes, prevStudyAnalytics.totalMinutes, 15) // 15 mins threshold
    },
    goals: {
      current: goalAnalytics.completionRate,
      previous: prevGoalAnalytics.completionRate,
      trend: getTrend(goalAnalytics.completionRate, prevGoalAnalytics.completionRate)
    },
    habits: {
      current: habitAnalytics.completionRate,
      previous: prevHabitAnalytics.completionRate,
      trend: getTrend(habitAnalytics.completionRate, prevHabitAnalytics.completionRate)
    },
    productivity: {
      current: productivityAnalysis.score,
      previous: prevProductivity.score,
      trend: getTrend(productivityAnalysis.score, prevProductivity.score)
    }
  }

  // 6. Overall data completion status
  const hasSufficientData = studySessionsCount(currentStudySessions) > 0 || exams.length > 0 || currentGoals.length > 0

  return {
    period,
    range: {
      start: dateKeys[0],
      end: dateKeys[dateKeys.length - 1],
      totalDays: dateKeys.length
    },
    hasSufficientData,
    summary: {
      studyMinutes: studyAnalytics.totalMinutes,
      studyConsistency: studyAnalytics.studyConsistency,
      goalsCompleted: goalAnalytics.completedCount,
      goalsTotal: goalAnalytics.totalCount,
      goalsCompletionRate: goalAnalytics.completionRate,
      overallSyllabusCompletion: syllabusProgress.length > 0
        ? Math.round(syllabusProgress.reduce((sum, s) => sum + s.completionRate, 0) / syllabusProgress.length)
        : 0,
      upcomingExamsCount: exams.filter(e => daysBetweenDates(todayKey, e.examDate) >= 0).length,
      productivityScore: productivityAnalysis.score
    },
    studyMetrics: studyAnalytics,
    syllabusProgress,
    examMetrics: examsAnalysis,
    habitMetrics: habitAnalytics,
    goalMetrics: goalAnalytics,
    productivityMetrics: productivityAnalysis,
    risks,
    strengths,
    weaknesses,
    trends,
    recommendations
  }
}

function studySessionsCount(sessions) {
  return sessions.length
}

/**
 * System prompt instructions for generating natural language reports or Q&A
 */
const aiAnalystInstructions = `You are MAX Academic and Productivity Analyst.
Your task is to interpret a structured JSON containing academic progress, study duration, exam deadlines, syllabus coverage, habits, and daily goals.

Convert these deterministic metrics into a highly polished, natural, and actionable response.
Strict rules:
1. Lead with the core findings immediately. Speak to the user directly (use "You" / "Your").
2. Focus on explaining WHY the metrics exist and WHAT the user needs to do next. Do not merely read back the numbers in text; translate them into priorities.
3. Be professional, supportive, motivating, yet direct.
4. When pointing out issues (e.g. exams approaching with low syllabus completion), prioritize which subject is high risk.
5. Limit the report to 150-250 words. Do not include signature, code fences, or unrelated assistant actions.`

/**
 * Ask LLM for natural-language analysis interpretation
 */
export async function generateAIAnalysisReport(userId, period = 'week', customStart = null, customEnd = null) {
  const reportData = await getAnalysisReport(userId, period, customStart, customEnd)
  const env = getEnv()
  const config = assistantProviderConfig(env)

  if (!config.apiKey) {
    return {
      report: `### System Notice: AI Provider Key Missing\nTo unlock the full power of AI analysis, configure an AI provider (Groq, Gemini, or OpenAI) in your settings. In the meantime, here is your deterministic analysis:\n\n* **Productivity Score**: ${reportData.summary.productivityScore}/100\n* **Study Duration**: ${Math.floor(reportData.summary.studyMinutes / 60)}h ${reportData.summary.studyMinutes % 60}m\n* **Daily Goal Completion**: ${reportData.summary.goalsCompletionRate}%\n* **Overall Syllabus**: ${reportData.summary.overallSyllabusCompletion}%`,
      data: reportData
    }
  }

  const client = new OpenAI({
    apiKey: config.apiKey,
    baseURL: config.baseURL,
    timeout: 30_000,
    maxRetries: 0
  })

  const messages = [
    { role: 'system', content: aiAnalystInstructions },
    { role: 'user', content: `Please interpret my productivity analysis data for this period:
Data JSON:
${JSON.stringify(reportData, null, 2)}` }
  ]

  try {
    const response = await client.chat.completions.create({
      model: config.model,
      messages,
      temperature: 0.3,
      max_tokens: 800
    })

    const reportText = response.choices[0]?.message?.content || 'Unable to generate report content.'
    return {
      report: reportText,
      data: reportData
    }
  } catch (error) {
    throw new ApiError(`AI analysis failed: ${error.message}`, 502)
  }
}

/**
 * Q&A interface for the Analysis workspace
 */
export async function askAIAboutProgress(userId, period, customStart, customEnd, question) {
  if (!question || !question.trim()) {
    throw new ApiError('Question is required', 400)
  }

  const reportData = await getAnalysisReport(userId, period, customStart, customEnd)
  const env = getEnv()
  const config = assistantProviderConfig(env)

  if (!config.apiKey) {
    throw new ApiError('AI Provider not configured. Please add an API key in settings.', 400)
  }

  const client = new OpenAI({
    apiKey: config.apiKey,
    baseURL: config.baseURL,
    timeout: 30_000,
    maxRetries: 0
  })

  const messages = [
    {
      role: 'system',
      content: `${aiAnalystInstructions}
You are answering a specific question from the user regarding their progress metrics. Ground your answer in the provided report data JSON. Be brief, specific, and construct a supportive recovery plan or prioritizations where requested.`
    },
    {
      role: 'user',
      content: `Here is my productivity data:
${JSON.stringify(reportData, null, 2)}

User Question: "${question}"`
    }
  ]

  try {
    const response = await client.chat.completions.create({
      model: config.model,
      messages,
      temperature: 0.4,
      max_tokens: 800
    })

    return {
      reply: response.choices[0]?.message?.content || 'No response returned from assistant.'
    }
  } catch (error) {
    throw new ApiError(`AI request failed: ${error.message}`, 502)
  }
}
