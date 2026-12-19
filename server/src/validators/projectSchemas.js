import { z } from 'zod'
import { idParamsSchema, optionalTrimmed, paginationSchema } from './commonSchemas.js'

export const createProjectSchema = z.object({
  name: z.string().trim().min(1, 'Project name is required').max(150),
  description: optionalTrimmed(2000),
  context: optionalTrimmed(6000),
  folderPath: z.string().trim().max(500).nullable().optional(),
  color: z.string().trim().max(40).nullable().optional(),
  status: z.enum(['ACTIVE', 'ARCHIVED']).default('ACTIVE'),
}).strict()

export const updateProjectSchema = createProjectSchema.partial().refine(
  (value) => Object.keys(value).length > 0,
  'Provide at least one change',
)

export const projectParamsSchema = idParamsSchema

export const projectQuerySchema = z.object({
  ...paginationSchema,
  status: z.enum(['ACTIVE', 'ARCHIVED']).optional(),
  search: z.string().trim().max(150).optional(),
}).strict()
