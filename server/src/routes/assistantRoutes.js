import express from 'express'
import { Router } from 'express'
import * as controller from '../controllers/assistantController.js'
import { authenticate } from '../middleware/authenticate.js'
import {
  assistantActionLimiter,
  assistantDocumentLimiter,
  assistantLimiter,
  assistantVoiceLimiter,
} from '../middleware/rateLimiter.js'
import { validate } from '../middleware/validate.js'
import {
  assistantActionParamsSchema,
  assistantDocumentParamsSchema,
  assistantDocumentUploadSchema,
  assignDocumentProjectSchema,
  documentAnalyzeSchema,
  imageStudioSchema,
  assistantMessageSchema,
  bulkDeleteConversationsSchema,
  conversationParamsSchema,
  exportFormatQuerySchema,
  voiceSpeechSchema,
  voiceTranscriptionSchema,
} from '../validators/assistantSchemas.js'

const router = Router()
const messageBodyParser = express.json({ limit: '36mb', strict: true })
const actionBodyParser = express.json({ limit: '100kb', strict: true })
const documentBodyParser = express.json({ limit: '36mb', strict: true })

// Signed media routes enforce either bearer JWT or time-bounded HMAC bound to userId / verified URL
router.get('/media/proxy', controller.mediaProxy)
router.get('/media/:mediaId', controller.mediaFile)

router.use(authenticate)
router.post('/message', assistantLimiter, messageBodyParser, validate({ body: assistantMessageSchema }), controller.message)
router.post('/message/stream', assistantLimiter, messageBodyParser, validate({ body: assistantMessageSchema }), controller.messageStream)
router.post('/documents', assistantDocumentLimiter, documentBodyParser, validate({ body: assistantDocumentUploadSchema }), controller.createDocument)
router.post('/documents/analyze', assistantDocumentLimiter, actionBodyParser, validate({ body: documentAnalyzeSchema }), controller.analyzeDocuments)
router.get('/documents', controller.documents)
router.patch('/documents/:id/project', actionBodyParser, validate({ params: assistantDocumentParamsSchema, body: assignDocumentProjectSchema }), controller.assignDocumentProject)
router.delete('/documents/:id', validate({ params: assistantDocumentParamsSchema }), controller.removeDocument)
router.post('/images', assistantLimiter, messageBodyParser, validate({ body: imageStudioSchema }), controller.image)
router.post('/transcribe', assistantVoiceLimiter, messageBodyParser, validate({ body: voiceTranscriptionSchema }), controller.transcribe)
router.post('/speech', assistantVoiceLimiter, actionBodyParser, validate({ body: voiceSpeechSchema }), controller.speech)
router.post('/actions/:actionId/confirm', assistantActionLimiter, actionBodyParser, validate({ params: assistantActionParamsSchema }), controller.confirm)
router.post('/actions/:actionId/cancel', assistantActionLimiter, actionBodyParser, validate({ params: assistantActionParamsSchema }), controller.cancel)
router.get('/status', controller.status)
router.post('/models/refresh', controller.refreshModels)
router.get('/diagnostics', controller.diagnostics)
router.get('/conversations', controller.conversations)
router.delete('/conversations', controller.clearConversations)
router.post('/conversations/bulk-delete', actionBodyParser, validate({ body: bulkDeleteConversationsSchema }), controller.bulkRemoveConversations)
router.get('/conversations/export', validate({ query: exportFormatQuerySchema }), controller.exportConversations)
router.get('/conversations/:id', validate({ params: conversationParamsSchema }), controller.conversation)
router.get('/conversations/:id/export', validate({ params: conversationParamsSchema, query: exportFormatQuerySchema }), controller.exportOneConversation)
router.delete('/conversations/:id', validate({ params: conversationParamsSchema }), controller.removeConversation)
export default router
