import { z } from 'zod'

export const progressQuerySchema = z.object({ range: z.enum(['7d', '30d']).default('7d') }).strict()
