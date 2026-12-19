import { z } from 'zod'
import { idParamsSchema } from './commonSchemas.js'

const attachmentName = z.string().trim().min(1).max(180)
const attachmentMimeType = z.string().trim().min(1).max(100)
const attachmentSize = z.number().int().positive()
const dataUrl = z.string().regex(/^data:[a-z0-9.+-]+\/[a-z0-9.+-]+;base64,[a-z0-9+/=\r\n]+$/i)

const pdfPageImageSchema = z.object({
  pageNumber: z.number().int().min(1).max(10_000),
  name: attachmentName,
  mimeType: z.literal('image/jpeg'),
  size: attachmentSize.max(1536 * 1024),
  dataUrl: dataUrl.max(2_200_000),
}).strict()

const textAttachmentSchema = z.object({
  kind: z.literal('text'),
  name: attachmentName,
  mimeType: attachmentMimeType,
  size: attachmentSize.max(8 * 1024 * 1024),
  text: z.string().min(1).max(2_000_000),
  pageImages: z.array(pdfPageImageSchema).max(60).optional(),
}).strict().superRefine((value, context) => {
  if (value.pageImages?.length && value.mimeType !== 'application/pdf') {
    context.addIssue({ code: 'custom', path: ['pageImages'], message: 'Page images are supported only for PDF documents' })
  }
  const pageImageBytes = (value.pageImages || []).reduce((sum, page) => sum + page.size, 0)
  if (pageImageBytes > 24 * 1024 * 1024) {
    context.addIssue({ code: 'custom', path: ['pageImages'], message: 'PDF page images must total 24 MB or less' })
  }
})

const imageAttachmentSchema = z.object({
  kind: z.literal('image'),
  name: attachmentName,
  mimeType: z.enum(['image/jpeg', 'image/png', 'image/webp']),
  size: attachmentSize.max(8 * 1024 * 1024),
  dataUrl: dataUrl.max(11_300_000),
}).strict()

const mediaAttachmentSchema = z.object({
  kind: z.enum(['audio', 'video']),
  name: attachmentName,
  mimeType: z.enum([
    'audio/flac',
    'audio/m4a',
    'audio/mp4',
    'audio/mpeg',
    'audio/ogg',
    'audio/wav',
    'audio/webm',
    'video/mp4',
    'video/mpeg',
    'video/webm',
  ]),
  size: attachmentSize.max(25 * 1024 * 1024),
  dataUrl: dataUrl.max(35_000_000),
}).strict()

export const assistantAudioAttachmentSchema = z.object({
  kind: z.literal('audio'),
  name: attachmentName,
  mimeType: z.enum([
    'audio/flac',
    'audio/m4a',
    'audio/mp4',
    'audio/mpeg',
    'audio/ogg',
    'audio/wav',
    'audio/webm',
  ]),
  size: attachmentSize.max(25 * 1024 * 1024),
  dataUrl: dataUrl.max(35_000_000),
}).strict()

export const assistantAttachmentSchema = z.union([
  textAttachmentSchema,
  imageAttachmentSchema,
  mediaAttachmentSchema,
])

const toolObservationSchema = z.object({
  step: z.number().int().min(1).max(5),
  actionType: z.string().trim().min(1).max(60),
  status: z.enum(['executed', 'failed', 'cancelled', 'timed_out', 'permission_denied']),
  summary: z.string().trim().min(1).max(4000),
  path: z.string().trim().max(500).optional(),
  exitCode: z.number().int().optional(),
  error: z.string().trim().max(600).optional(),
}).strict()

export const assistantMessageSchema = z.object({
  conversationId: z.string().min(1).max(120).nullable().default(null),
  projectId: z.string().min(1).max(120).nullable().default(null),
  message: z.string().trim().max(8000).default(''),
  attachments: z.array(assistantAttachmentSchema).max(4).default([]),
  documentIds: z.array(z.string().min(1).max(120)).max(10).default([]),
  toolObservations: z.array(toolObservationSchema).max(5).optional().default([]),
  executedActionFingerprints: z.array(z.string().trim().max(300)).max(10).optional().default([]),
  maxToolSteps: z.number().int().min(1).max(5).optional().default(3),
  provider: z.enum(['auto', 'openai', 'groq', 'gemini', 'anthropic', 'deepseek', 'mistral', 'openrouter', 'custom']).default('auto'),
  model: z.string().trim().regex(/^[a-z0-9][a-z0-9._:/-]{0,120}$/i).nullable().default(null),
  mode: z.enum(['standard', 'english_practice', 'study_live']).default('standard'),
  practiceTopic: z.enum(['everyday', 'interview', 'workplace', 'travel', 'presentation']).nullable().default(null),
  practiceLevel: z.enum(['beginner', 'intermediate', 'advanced']).nullable().default(null),
  studyContext: z.string().trim().max(16_000).nullable().default(null),
  spokenMode: z.boolean().optional().default(false),
  location: z.object({
    city: z.string().trim().max(120).optional(),
    lat: z.number().min(-90).max(90).optional(),
    lon: z.number().min(-180).max(180).optional(),
    source: z.enum(['manual', 'geolocation', 'none']).optional(),
  }).nullable().optional().default(null),
}).strict()
  .superRefine((value, context) => {
    if (!value.message && !value.attachments.length && !value.documentIds.length && !value.toolObservations.length) {
      context.addIssue({ code: 'custom', path: ['message'], message: 'Enter a message or attach a supported file' })
    }
    const totalBytes = value.attachments.reduce((sum, attachment) => sum
      + attachment.size
      + (attachment.kind === 'text'
        ? (attachment.pageImages || []).reduce((pageSum, page) => pageSum + page.size, 0)
        : 0), 0)
    if (totalBytes > 25 * 1024 * 1024) {
      context.addIssue({ code: 'custom', path: ['attachments'], message: 'Attachments must total 25 MB or less' })
    }
    if (value.mode === 'english_practice' && !value.practiceTopic) {
      context.addIssue({ code: 'custom', path: ['practiceTopic'], message: 'Choose an English practice topic' })
    }
    if (value.mode === 'english_practice' && !value.practiceLevel) {
      context.addIssue({ code: 'custom', path: ['practiceLevel'], message: 'Choose an English practice level' })
    }
    const maxSteps = value.maxToolSteps ?? 3
    if ((value.toolObservations || []).length > maxSteps) {
      context.addIssue({ code: 'custom', path: ['toolObservations'], message: `Tool observations cannot exceed maxToolSteps (${maxSteps})` })
    }
    for (const obs of (value.toolObservations || [])) {
      if (obs.step > maxSteps) {
        context.addIssue({ code: 'custom', path: ['toolObservations'], message: `Tool step ${obs.step} exceeds configured step limit (${maxSteps})` })
        break
      }
    }
  })
  .transform((value) => ({
    ...value,
    message: value.message || (value.toolObservations?.length
      ? 'Use the verified tool observations to complete the request or pick the next step.'
      : 'Please analyze the selected files and provide the most useful result.'),
  }))

export const assistantDocumentUploadSchema = z.object({
  document: textAttachmentSchema,
  projectId: z.string().min(1).max(120).nullable().optional().default(null),
  provider: z.enum(['auto', 'openai', 'groq', 'gemini', 'anthropic', 'deepseek', 'mistral', 'openrouter', 'custom']).default('auto'),
  model: z.string().trim().regex(/^[a-z0-9][a-z0-9._:/-]{0,120}$/i).nullable().default(null),
}).strict()
export const assistantDocumentParamsSchema = idParamsSchema
export const assignDocumentProjectSchema = z.object({
  projectId: z.string().min(1).max(120).nullable(),
}).strict()
export const documentAnalyzeSchema = z.object({
  documentIds: z.array(z.string().min(1).max(120)).min(1).max(10),
  mode: z.enum(['compare', 'report']).default('report'),
  prompt: z.string().trim().max(2000).optional().default(''),
}).strict()

const imageStudioSourceSchema = z.object({
  name: attachmentName,
  mimeType: z.enum(['image/jpeg', 'image/png', 'image/webp']),
  size: attachmentSize.max(8 * 1024 * 1024),
  dataUrl: dataUrl.max(11_300_000),
}).strict()

export const imageStudioSchema = z.object({
  prompt: z.string().trim().min(3).max(1_600),
  mode: z.enum(['generate', 'edit']).default('generate'),
  style: z.enum(['photorealistic', 'cinematic', 'illustration', 'three_d', 'watercolor', 'minimal', 'pixel_art']).default('photorealistic'),
  size: z.enum(['1024x1024', '1536x1024', '1024x1536']).default('1024x1024'),
  quality: z.enum(['low', 'medium']).default('low'),
  sourceImage: imageStudioSourceSchema.nullable().default(null),
}).strict().superRefine((value, context) => {
  if (value.mode === 'edit' && !value.sourceImage) {
    context.addIssue({ code: 'custom', path: ['sourceImage'], message: 'Upload an image before requesting an edit' })
  }
})

export const assistantActionParamsSchema = z.object({ actionId: z.string().min(1).max(120) })
export const conversationParamsSchema = idParamsSchema
export const bulkDeleteConversationsSchema = z.object({
  ids: z.array(z.string().trim().min(1).max(120)).min(1).max(100),
}).strict()
export const exportFormatQuerySchema = z.object({
  format: z.enum(['json', 'markdown']).optional().default('markdown'),
}).strict()

export const voiceTranscriptionSchema = z.object({
  audio: assistantAudioAttachmentSchema,
}).strict()

export const voiceSpeechSchema = z.object({
  text: z.string().trim().min(1).max(600),
  voice: z.enum(['mymate', 'autumn', 'diana', 'hannah', 'austin', 'daniel', 'troy']).optional(),
}).strict()
