import { z } from 'zod'
import { dateKeySchema, idParamsSchema } from './commonSchemas.js'

export const createHabitSchema = z.object({
  name: z.string().trim().min(1).max(150),
  frequency: z.enum(['DAILY', 'SELECTED_DAYS']).default('DAILY'),
  selectedDays: z.array(z.number().int().min(0).max(6)).max(7).default([]),
}).strict().superRefine((value, ctx) => {
  if (value.frequency === 'SELECTED_DAYS' && !value.selectedDays.length) ctx.addIssue({ code: 'custom', path: ['selectedDays'], message: 'Choose at least one weekday' })
  if (new Set(value.selectedDays).size !== value.selectedDays.length) ctx.addIssue({ code: 'custom', path: ['selectedDays'], message: 'Weekdays cannot be duplicated' })
})
export const updateHabitSchema = z.object({ name: z.string().trim().min(1).max(150).optional(), frequency: z.enum(['DAILY', 'SELECTED_DAYS']).optional(), selectedDays: z.array(z.number().int().min(0).max(6)).max(7).optional() }).strict().refine((value) => Object.keys(value).length > 0, 'Provide at least one change')
export const habitParamsSchema = idParamsSchema
export const habitCompletionParamsSchema = idParamsSchema.extend({ date: dateKeySchema })
export const habitCompletionSchema = z.object({ date: dateKeySchema }).strict()
