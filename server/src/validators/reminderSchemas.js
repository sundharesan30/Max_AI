import { z } from 'zod'
import { idParamsSchema, optionalTrimmed, paginationSchema } from './commonSchemas.js'

export const createReminderSchema = z.object({
  title: z.string().trim().min(1).max(150),
  description: optionalTrimmed(1000),
  scheduledAt: z.iso.datetime({ offset: true }),
  repeat: z.enum(['NONE', 'DAILY', 'WEEKLY', 'MONTHLY']).default('NONE'),
  enabled: z.boolean().default(true),
}).strict()
export const updateReminderSchema = createReminderSchema.partial().refine((value) => Object.keys(value).length > 0, 'Provide at least one change')
export const toggleReminderSchema = z.object({ enabled: z.boolean() }).strict()
export const reminderParamsSchema = idParamsSchema
export const reminderQuerySchema = z.object({ ...paginationSchema, enabled: z.enum(['true', 'false']).optional(), upcoming: z.enum(['true', 'false']).optional() }).strict()
