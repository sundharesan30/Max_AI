import { z } from 'zod'
import { idParamsSchema, optionalTrimmed, paginationSchema } from './commonSchemas.js'

export const createNoteSchema = z.object({ title: z.string().trim().min(1).max(150), content: z.string().trim().max(10000).default(''), category: optionalTrimmed(50), projectId: z.string().trim().min(1).max(120).nullable().optional() }).strict()
export const updateNoteSchema = createNoteSchema.partial().refine((value) => Object.keys(value).length > 0, 'Provide at least one change')
export const pinNoteSchema = z.object({ pinned: z.boolean() }).strict()
export const noteParamsSchema = idParamsSchema
export const noteQuerySchema = z.object({ ...paginationSchema, search: z.string().trim().max(150).optional(), category: z.string().trim().max(50).optional(), projectId: z.string().trim().min(1).max(120).optional() }).strict()
