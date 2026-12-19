import { z } from 'zod'

export const idParamsSchema = z.object({ id: z.string().trim().min(1).max(120) })
export const paginationSchema = {
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(50),
}
export const optionalTrimmed = (max) => z.string().trim().max(max).optional()
export const dateKeySchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use YYYY-MM-DD format').refine((value) => {
  const date = new Date(`${value}T00:00:00Z`)
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value
}, 'Date is invalid')
