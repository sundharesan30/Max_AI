import { z } from 'zod'

export const generateQuizSchema = z.object({
  mode: z.enum(['TOPIC_PRACTICE', 'SUBJECT_QUIZ', 'EXAM_PREP', 'MOCK_EXAM']).default('TOPIC_PRACTICE'),
  title: z.string().max(150).optional(),
  subjectId: z.string().optional(),
  topicIds: z.array(z.string()).default([]),
  targetExamId: z.string().optional(),
  questionCount: z.coerce.number().int().min(1).max(50).default(10),
  durationMinutes: z.coerce.number().int().min(5).max(180).optional(),
  documentIds: z.array(z.string()).default([]),
})

export const recordAnswerSchema = z.object({
  questionId: z.string().min(1, 'questionId is required'),
  selectedOption: z.string().max(500).optional(),
  immediateFeedback: z.boolean().default(false),
})

export const quizParamsSchema = z.object({
  id: z.string().min(1, 'Quiz id is required'),
})

export const quizQuerySchema = z.object({
  mode: z.enum(['TOPIC_PRACTICE', 'SUBJECT_QUIZ', 'EXAM_PREP', 'MOCK_EXAM']).optional(),
  status: z.enum(['DRAFT', 'READY', 'IN_PROGRESS', 'COMPLETED', 'ABANDONED']).optional(),
  subjectId: z.string().optional(),
  limit: z.coerce.number().min(1).max(100).default(20),
  page: z.coerce.number().min(1).default(1),
})
