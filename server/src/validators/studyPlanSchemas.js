import { z } from 'zod'

export const generateStudyPlanSchema = z.object({
  mode: z.enum(['DAILY', 'WEEKLY', 'EXAM_PREP']).default('DAILY'),
  startDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Invalid date format (YYYY-MM-DD)').optional(),
  availableMinutesPerDay: z.number().int().min(30).max(720).default(180),
  examId: z.string().min(1).optional(),
  preferredTime: z.enum(['Morning', 'Afternoon', 'Evening']).default('Evening'),
})

export const updateStudyPlanSchema = z.object({
  title: z.string().min(1).max(150).optional(),
  description: z.string().max(1000).nullable().optional(),
  status: z.enum(['DRAFT', 'ACTIVE', 'COMPLETED', 'CANCELLED']).optional(),
})

export const updateStudyPlanItemSchema = z.object({
  status: z.enum(['PENDING', 'IN_PROGRESS', 'COMPLETED', 'SKIPPED']).optional(),
  durationMinutes: z.number().int().min(10).max(300).optional(),
  notes: z.string().max(1000).nullable().optional(),
})

export const approveStudyPlanSchema = z.object({
  createTasks: z.boolean().default(false),
})

export const studyPlanQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(20),
  status: z.enum(['DRAFT', 'ACTIVE', 'COMPLETED', 'CANCELLED']).optional(),
  mode: z.enum(['DAILY', 'WEEKLY', 'EXAM_PREP']).optional(),
})

export const studyPlanParamsSchema = z.object({
  id: z.string().min(1),
})

export const studyPlanItemParamsSchema = z.object({
  itemId: z.string().min(1),
})
