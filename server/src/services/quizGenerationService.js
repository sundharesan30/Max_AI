import OpenAI from 'openai'
import { z } from 'zod'
import { getPrisma } from '../config/database.js'
import { getEnv } from '../config/env.js'
import { ApiError } from '../utils/apiError.js'
import { assistantProviderConfig } from './assistantService.js'
import { withProviderControl } from './aiRequestManager.js'
import { searchRelevantMemories, formatMemoriesForContext } from './memoryService.js'
import { retrieveDocumentContext } from './documentRagService.js'
import { daysBetweenDates } from './analyticsEngine.js'

export const aiQuestionItemSchema = z.object({
  questionText: z.string().min(5),
  topicId: z.string(),
  difficulty: z.enum(['EASY', 'MEDIUM', 'HARD']).default('MEDIUM'),
  options: z.array(z.string().min(1)).length(4),
  correctOption: z.string().min(1),
  explanation: z.string().min(5),
  sourceMetadata: z.string().optional(),
})

export const aiQuizGenerationSchema = z.object({
  title: z.string().min(3),
  description: z.string().optional(),
  questions: z.array(aiQuestionItemSchema),
})

/**
 * Calculates deterministic question distribution across topics and difficulties
 */
export function calculateQuestionDistribution({
  topics = [],
  profiles = [],
  questionCount = 10,
  nearestExam = null,
  currentDateStr = new Date().toISOString().slice(0, 10),
}) {
  if (topics.length === 0) return []

  const profileMap = new Map(profiles.map((p) => [p.topicId, p]))

  // Calculate weight for each topic
  const weightedTopics = topics.map((topic) => {
    const profile = profileMap.get(topic.id)
    let weight = 10 // Baseline

    if (profile) {
      if (profile.state === 'STRUGGLING') weight += 20
      else if (profile.state === 'LEARNING') weight += 12
      else if (profile.state === 'DEVELOPING') weight += 8
      else if (profile.state === 'MASTERED' && profile.retentionRisk === 'LOW') weight -= 4

      if (profile.retentionRisk === 'HIGH') weight += 15
      else if (profile.retentionRisk === 'MEDIUM') weight += 7
    }

    if (nearestExam) {
      const days = daysBetweenDates(currentDateStr, nearestExam.examDate)
      if (days <= 3) weight += 15
      else if (days <= 7) weight += 8
    }

    // Recommended difficulty
    let targetDifficulty = 'MEDIUM'
    if (profile) {
      if (profile.state === 'STRUGGLING') targetDifficulty = 'EASY'
      else if (profile.state === 'LEARNING') targetDifficulty = 'EASY'
      else if (profile.state === 'STRONG' || profile.state === 'MASTERED') targetDifficulty = 'HARD'
    }

    return {
      topicId: topic.id,
      title: topic.title,
      unit: topic.unit,
      subjectId: topic.subjectId,
      weight: Math.max(1, weight),
      targetDifficulty,
      profile,
    }
  })

  // Distribute question count proportionally
  const totalWeight = weightedTopics.reduce((sum, t) => sum + t.weight, 0)
  let allocated = 0
  const distribution = []

  weightedTopics.forEach((wt, idx) => {
    let count
    if (idx === weightedTopics.length - 1) {
      count = Math.max(1, questionCount - allocated)
    } else {
      count = Math.max(1, Math.round((wt.weight / totalWeight) * questionCount))
      if (allocated + count > questionCount) count = Math.max(1, questionCount - allocated)
    }
    allocated += count
    for (let i = 0; i < count; i += 1) {
      if (distribution.length < questionCount) {
        distribution.push({
          topicId: wt.topicId,
          topicTitle: wt.title,
          unit: wt.unit,
          difficulty: wt.targetDifficulty,
        })
      }
    }
  })

  // Fill remainder if needed
  while (distribution.length < questionCount) {
    const fallbackTopic = weightedTopics[distribution.length % weightedTopics.length]
    distribution.push({
      topicId: fallbackTopic.topicId,
      topicTitle: fallbackTopic.title,
      unit: fallbackTopic.unit,
      difficulty: fallbackTopic.targetDifficulty,
    })
  }

  return distribution.slice(0, questionCount)
}

/**
 * Deterministic question fallback generator when AI is unavailable
 */
export function generateDeterministicQuestions(slots = [], subjectName = 'Academic Subject') {
  return slots.map((slot, index) => {
    const title = slot.topicTitle || 'Core Concept'
    const unit = slot.unit ? ` (${slot.unit})` : ''

    if (slot.difficulty === 'EASY') {
      return {
        questionText: `What is the primary fundamental objective of ${title}${unit} in ${subjectName}?`,
        topicId: slot.topicId,
        difficulty: 'EASY',
        options: [
          `To understand and apply the core principles of ${title}`,
          `To bypass foundational constraints without analysis`,
          `To eliminate the need for systematic testing`,
          `To replace all underlying architecture with default settings`,
        ],
        correctOption: `To understand and apply the core principles of ${title}`,
        explanation: `Foundational mastery of ${title} requires knowing its core definition and practical problem-solving objectives.`,
        sourceMetadata: 'Syllabus Grounded Deterministic Generator',
      }
    }

    if (slot.difficulty === 'HARD') {
      return {
        questionText: `Under which scenario would the implementation of ${title}${unit} exhibit degraded computational performance or design bottlenecks?`,
        topicId: slot.topicId,
        difficulty: 'HARD',
        options: [
          `When inputs violate optimal boundary conditions and cause worst-case time/space scaling`,
          `When all parameters are pre-sorted and fit comfortably in CPU L1 cache`,
          `When memory usage is strictly O(1) across recursive iterations`,
          `When operations are completely decoupled and executed in parallel`,
        ],
        correctOption: `When inputs violate optimal boundary conditions and cause worst-case time/space scaling`,
        explanation: `Advanced mastery of ${title} involves analyzing worst-case performance limits and constraint violations.`,
        sourceMetadata: 'Syllabus Grounded Deterministic Generator',
      }
    }

    // Default: MEDIUM
    return {
      questionText: `Which of the following statements best describes an effective methodology for ${title}${unit}?`,
      topicId: slot.topicId,
      difficulty: 'MEDIUM',
      options: [
        `Analyzing problem constraints and choosing the appropriate algorithmic technique for ${title}`,
        `Assuming static memory allocation is always optimal for all datasets`,
        `Ignoring runtime complexity and focusing solely on syntax style`,
        `Re-executing failed test cases without modifying recurrence state`,
      ],
      correctOption: `Analyzing problem constraints and choosing the appropriate algorithmic technique for ${title}`,
      explanation: `Solving problems in ${title} effectively requires matching constraints with systematic principles.`,
      sourceMetadata: 'Syllabus Grounded Deterministic Generator',
    }
  })
}

/**
 * Generates quiz questions using Adaptive Learning distribution, RAG documents, and AI provider with deterministic fallback
 */
export async function generateQuizQuestions(userId, {
  mode = 'TOPIC_PRACTICE',
  title = null,
  subjectId = null,
  topicIds = [],
  targetExamId = null,
  questionCount = 10,
  durationMinutes = 30,
  documentIds = [],
}) {
  const prisma = getPrisma()
  const currentDateStr = new Date().toISOString().slice(0, 10)

  // 1. Resolve Subject & Syllabus Topics
  let topics = []
  let subject = null
  let targetExam = null

  if (targetExamId) {
    targetExam = await prisma.exam.findFirst({
      where: { id: targetExamId, userId },
      include: { subject: true },
    })
    if (targetExam) {
      subject = targetExam.subject
      subjectId = targetExam.subjectId
    }
  }

  if (subjectId && !subject) {
    subject = await prisma.subject.findFirst({
      where: { id: subjectId, userId },
    })
  }

  if (topicIds && topicIds.length > 0) {
    topics = await prisma.syllabusTopic.findMany({
      where: { id: { in: topicIds }, userId },
      include: { subject: true },
    })
  } else if (subjectId) {
    topics = await prisma.syllabusTopic.findMany({
      where: { subjectId, userId },
      include: { subject: true },
    })
  } else {
    // If no topics or subject specified, fetch user's top syllabus topics
    topics = await prisma.syllabusTopic.findMany({
      where: { userId },
      include: { subject: true },
      take: 20,
    })
  }

  if (topics.length === 0) {
    throw new ApiError(400, 'Not enough verified study material is available to generate a reliable quiz for this topic.')
  }

  if (!subject && topics[0]?.subject) {
    subject = topics[0].subject
  }

  // 2. Fetch TopicLearningProfiles for adaptive weighting
  const topicIdList = topics.map((t) => t.id)
  const profiles = await prisma.topicLearningProfile.findMany({
    where: { userId, topicId: { in: topicIdList } },
  })

  // 3. Compute Adaptive Distribution
  const slots = calculateQuestionDistribution({
    topics,
    profiles,
    questionCount,
    nearestExam: targetExam,
    currentDateStr,
  })

  // 4. Retrieve RAG / Document Context if available
  let ragContext = ''
  let allDocIds = [...(documentIds || [])]
  if (allDocIds.length === 0) {
    try {
      const topicMaterials = await prisma.courseMaterial.findMany({
        where: {
          userId,
          OR: [
            { derivedTopics: { some: { id: { in: topicIdList } } } },
            { topicId: { in: topicIdList } },
            ...(subjectId ? [{ subjectId }] : []),
          ],
          documentId: { not: null },
        },
        select: { documentId: true },
        take: 5,
      })
      allDocIds = [...new Set(topicMaterials.map((m) => m.documentId).filter(Boolean))]
    } catch {
      // Non-fatal fallback
    }
  }

  if (allDocIds.length > 0) {
    try {
      const topicQuery = topics.map((t) => t.title).join(' ')
      const retrieved = await retrieveDocumentContext(userId, topicQuery, allDocIds, prisma)
      if (retrieved && retrieved.context) {
        ragContext = retrieved.context
      }
    } catch {
      // RAG retrieval failure is non-fatal
    }
  }

  // 5. Retrieve User Memories
  let memoryContext = ''
  try {
    const memoryQuery = `${subject?.name || ''} ${topics.slice(0, 3).map((t) => t.title).join(' ')}`
    const memories = await searchRelevantMemories(userId, memoryQuery, { limit: 3 })
    if (memories && memories.length > 0) {
      memoryContext = formatMemoriesForContext(memories)
    }
  } catch {
    // Memory retrieval failure is non-fatal
  }

  const quizTitle = title || (
    mode === 'MOCK_EXAM' ? `Mock Exam: ${subject?.name || 'Academic Assessment'}`
      : mode === 'EXAM_PREP' ? `Exam Prep: ${targetExam?.title || subject?.name || 'Targeted Practice'}`
        : mode === 'SUBJECT_QUIZ' ? `${subject?.name || 'Subject'} Quiz`
          : `Practice: ${topics[0]?.title || 'Syllabus Topic'}`
  )

  // 6. Attempt AI Generation
  const env = getEnv()
  let provider = null
  try {
    provider = assistantProviderConfig(env)
  } catch {
    provider = null
  }

  let finalQuestions = null

  if (provider && provider.apiKey) {
    try {
      const prompt = `You are MAX's Senior Academic Examiner.
Generate an accurate, high-quality multiple choice quiz grounded in the student's syllabus.

CRITICAL INSTRUCTIONS:
- You must generate EXACTLY ${questionCount} multiple choice questions (MCQ).
- Each question must belong to one of the requested topics and match its assigned difficulty.
- Exactly 4 options per question. All 4 options must be distinct and plausible.
- Exactly one correctOption that matches one of the 4 options character-for-character.
- Provide a clear, educational explanation for why the correct option is right.
- DO NOT hallucinate facts outside the syllabus scope.
- When verified source evidence is insufficient for a topic, test foundational syllabus principles rather than inventing document-specific facts.
${memoryContext ? memoryContext + '\n' : ''}
${ragContext ? `VERIFIED ACADEMIC DOCUMENTS CONTEXT:\n${ragContext}\nWhen document context is provided above, ground your questions, correct answers, and explanations strictly in these verified document chunks and note slide or page citations where applicable.\n` : ''}

REQUESTED QUESTIONS SLOTS:
${JSON.stringify(slots, null, 2)}

Respond ONLY with valid JSON matching this schema:
{
  "title": "${quizTitle}",
  "description": "Brief pedagogical summary of this quiz assessment",
  "questions": [
    {
      "questionText": "Clear question text",
      "topicId": "exact topicId from slot",
      "difficulty": "EASY | MEDIUM | HARD",
      "options": ["Option A", "Option B", "Option C", "Option D"],
      "correctOption": "exact text of the correct option",
      "explanation": "Detailed explanation of the solution"
    }
  ]
}`

      const client = new OpenAI({
        apiKey: provider.apiKey,
        baseURL: provider.baseURL,
        timeout: 16_000,
        maxRetries: 0,
      })

      const { value: completion } = await withProviderControl(
        { provider: provider.provider || 'groq', model: provider.model, operation: 'quiz_generation', maxConcurrency: 2, maxRetries: 1 },
        ({ signal }) => client.chat.completions.create({
          model: provider.model,
          messages: [{ role: 'user', content: prompt }],
          response_format: { type: 'json_object' },
          temperature: 0.3,
          max_tokens: 2800,
        }, { signal }),
      )

      const rawContent = completion.choices?.[0]?.message?.content
      if (rawContent) {
        const parsed = JSON.parse(rawContent)
        const validated = aiQuizGenerationSchema.safeParse(parsed)
        if (validated.success && validated.data.questions.length >= questionCount) {
          // Normalize and verify each question
          const verified = []
          for (let i = 0; i < questionCount; i += 1) {
            const q = validated.data.questions[i]
            const options = Array.from(new Set(q.options))
            if (options.length === 4) {
              // Ensure correctOption matches one option exactly
              const matchingOpt = options.find((o) => o.trim().toLowerCase() === q.correctOption.trim().toLowerCase())
              if (matchingOpt) {
                verified.push({
                  questionText: q.questionText,
                  topicId: q.topicId || slots[i]?.topicId || topics[0].id,
                  difficulty: q.difficulty || slots[i]?.difficulty || 'MEDIUM',
                  options,
                  correctOption: matchingOpt,
                  explanation: q.explanation,
                  sourceMetadata: 'AI Grounded Syllabus Generator',
                })
              }
            }
          }

          if (verified.length === questionCount) {
            finalQuestions = verified
          }
        }
      }
    } catch {
      // Graceful fallback to deterministic generator
    }
  }

  // 7. Fallback to Grounded Deterministic Questions if AI was unavailable or invalid
  if (!finalQuestions || finalQuestions.length < questionCount) {
    finalQuestions = generateDeterministicQuestions(slots, subject?.name || 'Subject')
  }

  return {
    title: quizTitle,
    description: `${mode.replace('_', ' ')} covering ${topics.length} syllabus units (${questionCount} questions).`,
    mode,
    subjectId: subject?.id || null,
    targetExamId: targetExam?.id || null,
    questionCount,
    durationMinutes: mode === 'MOCK_EXAM' ? durationMinutes : null,
    questions: finalQuestions.slice(0, questionCount),
  }
}
