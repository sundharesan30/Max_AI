import { z } from 'zod'

export const recordEventSchema = z.object({
  topicId: z.string().min(1, 'topicId is required'),
  eventKind: z.enum([
    'STUDY_COMPLETED',
    'PRACTICE_ATTEMPT',
    'QUIZ_RESULT',
    'REVISION_COMPLETED',
    'SELF_ASSESSMENT',
    'TUTOR_SESSION',
  ]),
  durationMinutes: z.coerce.number().min(0).max(600).default(0),
  totalItems: z.coerce.number().min(0).max(500).default(0),
  correctItems: z.coerce.number().min(0).max(500).default(0),
  score: z.coerce.number().min(0).max(100).optional(),
  notes: z.string().max(500).optional(),
  metadata: z.union([z.string(), z.record(z.any())]).optional(),
  selfAssessment: z.coerce.number().min(1).max(5).optional(),
})

export const adaptiveTopicParamsSchema = z.object({
  topicId: z.string().min(1, 'topicId is required'),
})

export const adaptiveQuerySchema = z.object({
  state: z.enum(['UNSEEN', 'LEARNING', 'STRUGGLING', 'DEVELOPING', 'STRONG', 'MASTERED']).optional(),
  subjectId: z.string().optional(),
  search: z.string().max(100).optional(),
  limit: z.coerce.number().min(1).max(100).default(50),
  page: z.coerce.number().min(1).default(1),
})
