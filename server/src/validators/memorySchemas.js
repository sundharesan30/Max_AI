import { z } from 'zod'
import { idParamsSchema, paginationSchema } from './commonSchemas.js'

export const MEMORY_CATEGORIES = [
  'PROFILE',
  'PREFERENCE',
  'PERSONAL',
  'WORK',
  'INTEREST',
  'FINANCE',
  'HEALTH',
  'TOOL',
  'ACADEMIC',
  'GOAL',
  'PROJECT',
  'ROUTINE',
  'CONTEXT',
]

export const memoryCategorySchema = z.enum(MEMORY_CATEGORIES)

export const createMemorySchema = z.object({
  category: memoryCategorySchema,
  content: z.string().trim().min(1, 'Memory content cannot be empty').max(1000, 'Memory content cannot exceed 1000 characters'),
  importance: z.coerce.number().int().min(1).max(10).default(5),
  confidence: z.coerce.number().min(0).max(1).default(1.0),
  source: z.string().trim().max(80).optional().nullable(),
  pinned: z.boolean().optional().default(false),
  projectId: z.string().trim().min(1).max(120).optional().nullable(),
}).strict()

export const updateMemorySchema = z.object({
  category: memoryCategorySchema.optional(),
  content: z.string().trim().min(1, 'Memory content cannot be empty').max(1000, 'Memory content cannot exceed 1000 characters').optional(),
  importance: z.coerce.number().int().min(1).max(10).optional(),
  confidence: z.coerce.number().min(0).max(1).optional(),
  source: z.string().trim().max(80).optional().nullable(),
  pinned: z.boolean().optional(),
  projectId: z.string().trim().min(1).max(120).optional().nullable(),
}).strict().refine((value) => Object.keys(value).length > 0, 'Provide at least one change')

export const memoryParamsSchema = idParamsSchema

export const memoryQuerySchema = z.object({
  ...paginationSchema,
  category: memoryCategorySchema.optional(),
  projectId: z.string().trim().min(1).max(120).optional(),
  search: z.string().trim().max(200).optional(),
}).strict()
