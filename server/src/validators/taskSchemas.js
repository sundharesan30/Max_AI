import { z } from 'zod'
import { idParamsSchema, optionalTrimmed, paginationSchema } from './commonSchemas.js'

export const createTaskSchema = z.object({
  title: z.string().trim().min(1).max(150),
  description: optionalTrimmed(2000),
  category: optionalTrimmed(50),
  priority: z.enum(['LOW', 'MEDIUM', 'HIGH']).default('MEDIUM'),
  dueDate: z.iso.datetime({ offset: true }).nullable().optional(),
  projectId: z.string().trim().min(1).max(120).nullable().optional(),
}).strict()

export const updateTaskSchema = createTaskSchema.partial().refine((value) => Object.keys(value).length > 0, 'Provide at least one change')
export const completeTaskSchema = z.object({ completed: z.boolean() }).strict()
export const taskParamsSchema = idParamsSchema
export const taskQuerySchema = z.object({
  ...paginationSchema,
  status: z.enum(['all', 'pending', 'completed']).default('all'),
  priority: z.enum(['LOW', 'MEDIUM', 'HIGH']).optional(),
  category: z.string().trim().max(50).optional(),
  projectId: z.string().trim().min(1).max(120).optional(),
  search: z.string().trim().max(150).optional(),
  due: z.enum(['today', 'upcoming', 'overdue']).optional(),
}).strict()
