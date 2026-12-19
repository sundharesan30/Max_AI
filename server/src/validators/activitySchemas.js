import { z } from 'zod'
import { idParamsSchema, paginationSchema } from './commonSchemas.js'

export const createCalendarActivitySchema = z.object({
  title: z.string().trim().min(1).max(150),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Invalid activity date format (YYYY-MM-DD)'),
  time: z.string().trim().regex(/^(\d{2}:\d{2})?$/).optional().default(''),
  details: z.string().trim().max(1000).optional().default(''),
}).strict()

export const calendarActivityParamsSchema = idParamsSchema

export const calendarActivityQuerySchema = z.object({
  ...paginationSchema,
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
}).strict()
