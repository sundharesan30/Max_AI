import { z } from 'zod'

const email = z.string().trim().toLowerCase().email().max(254)
const password = z.string().min(8).max(72).regex(/[a-z]/, 'Password needs a lowercase letter').regex(/[A-Z]/, 'Password needs an uppercase letter').regex(/\d/, 'Password needs a number')

export const registerSchema = z.object({
  name: z.string().trim().min(1).max(80),
  email,
  password,
  timeZone: z.string().trim().min(1).max(80).default('UTC'),
}).strict()

export const loginSchema = z.object({ email, password: z.string().min(1).max(72) }).strict()
