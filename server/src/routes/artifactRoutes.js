import { Router } from 'express'
import { z } from 'zod'
import { authenticate } from '../middleware/authenticate.js'
import { assistantLimiter } from '../middleware/rateLimiter.js'
import { validate } from '../middleware/validate.js'
import {
  DELIVERABLE_FORMATS,
  DELIVERABLE_KINDS,
  generateDeliverableArtifact,
} from '../services/artifactGeneratorService.js'
import { ok } from '../utils/responses.js'

export const generateArtifactSchema = z.object({
  kind: z.enum(DELIVERABLE_KINDS).default('report'),
  format: z.enum(DELIVERABLE_FORMATS).default('pdf'),
  title: z.string().trim().min(1).max(160),
  subtitle: z.string().trim().max(240).optional(),
  prompt: z.string().trim().max(12_000).optional().default(''),
  sections: z.array(z.object({
    heading: z.string().trim().min(1).max(160),
    body: z.string().max(12_000).optional().default(''),
    bullets: z.array(z.string().max(500)).max(50).optional().default([]),
  }).strict()).max(30).optional(),
  tableRows: z.array(z.array(z.union([z.string(), z.number(), z.boolean(), z.null()])).max(30)).max(500).optional(),
}).strict()

const router = Router()
router.use(authenticate)

router.post('/generate', assistantLimiter, validate({ body: generateArtifactSchema }), async (req, res) => {
  const artifact = await generateDeliverableArtifact(req.validated.body)
  return ok(res, artifact, 201)
})

export default router
