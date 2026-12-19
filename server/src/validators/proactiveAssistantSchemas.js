import { z } from 'zod'

const timeSchema = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/)
const jobTypes = ['REMINDER', 'DAILY_BRIEFING', 'PROJECT_CHECK', 'RESEARCH', 'FILE_OPERATION']
const jobStatuses = ['WAITING', 'RUNNING', 'NEEDS_APPROVAL', 'COMPLETED', 'FAILED', 'CANCELLED']

export const createProactiveJobSchema = z.object({
  type: z.enum(jobTypes),
  title: z.string().trim().min(1).max(150),
  detail: z.string().trim().max(1000).optional(),
  payload: z.record(z.string(), z.unknown()).optional(),
  scheduledAt: z.string().datetime().optional(),
  recurrence: z.enum(['daily', 'weekly', 'monthly']).optional(),
  dedupeKey: z.string().trim().min(1).max(180).optional(),
  requiresApproval: z.boolean().optional(),
}).strict()

export const proactiveJobParamsSchema = z.object({ id: z.string().trim().min(1).max(100) }).strict()
export const updateProactiveJobSchema = z.object({
  status: z.enum(jobStatuses),
  detail: z.string().trim().max(1000).optional(),
  lastError: z.string().trim().max(1000).optional(),
}).strict()
export const briefingQuerySchema = z.object({
  weather: z.enum(['true', 'false']).optional(),
  news: z.enum(['true', 'false']).optional(),
  time: timeSchema.optional(),
}).strict()
