import { z } from 'zod'
import { getPrisma } from '../config/database.js'
import { paginationSchema } from '../validators/commonSchemas.js'

const LOW_RISK_ACTIONS = new Set([
  'OPEN_APPLICATION',
  'OPEN_FOLDER',
  'OPEN_URL',
  'WEB_SEARCH',
  'OPEN_YOUTUBE',
  'OPEN_MAIL_WEB',
  'OPEN_COLLEGE_MAIL',
  'LIST_DIRECTORY',
  'SEARCH_FILES',
  'READ_FILE',
  'OPEN_FILE_PATH',
  'READ_EMAILS',
  'SEARCH_EMAILS',
  'LIST_CALENDAR_EVENTS',
  'WEB_RESEARCH',
])

const HIGH_RISK_ACTIONS = new Set([
  'DELETE_FILE',
  'SEND_EMAIL',
  'CLOSE_APPLICATION',
  'RUN_PROJECT_COMMAND',
  'DIAGNOSE_ERROR',
  'PREPARE_BOOKING',
  'SUBMIT_FORM',
])

export function classifyActionRisk(actionType) {
  const normalized = String(actionType || '').toUpperCase()
  if (HIGH_RISK_ACTIONS.has(normalized)) return 'HIGH'
  if (LOW_RISK_ACTIONS.has(normalized)) return 'LOW'
  return 'MEDIUM'
}

export const createAuditLogSchema = z.object({
  actionType: z.string().trim().min(1).max(80),
  riskLevel: z.enum(['LOW', 'MEDIUM', 'HIGH']).optional(),
  target: z.string().trim().max(500).nullable().optional(),
  payload: z.record(z.string(), z.unknown()).default({}),
  status: z.enum(['PROPOSED', 'APPROVED', 'EXECUTED', 'FAILED', 'CANCELLED', 'DENIED']).default('EXECUTED'),
  resultSummary: z.string().trim().max(1000).nullable().optional(),
  error: z.string().trim().max(1000).nullable().optional(),
}).strict()

export const auditQuerySchema = z.object({
  ...paginationSchema,
  status: z.enum(['PROPOSED', 'APPROVED', 'EXECUTED', 'FAILED', 'CANCELLED', 'DENIED']).optional(),
  riskLevel: z.enum(['LOW', 'MEDIUM', 'HIGH']).optional(),
}).strict()

export async function recordAgentAudit(userId, input) {
  const data = createAuditLogSchema.parse(input)
  const riskLevel = data.riskLevel || classifyActionRisk(data.actionType)
  return getPrisma().desktopActionAudit.create({
    data: {
      userId,
      actionType: data.actionType,
      riskLevel,
      target: data.target || null,
      payload: data.payload,
      status: data.status,
      resultSummary: data.resultSummary || null,
      error: data.error || null,
    },
  })
}

export async function listAgentAudits(userId, query = {}) {
  const prisma = getPrisma()
  const where = { userId }
  if (query.status) where.status = query.status
  if (query.riskLevel) where.riskLevel = query.riskLevel
  const page = Math.max(1, Number(query.page) || 1)
  const limit = Math.min(100, Math.max(1, Number(query.limit) || 40))
  const skip = (page - 1) * limit

  const [items, total] = await Promise.all([
    prisma.desktopActionAudit.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      skip,
      take: limit,
    }),
    prisma.desktopActionAudit.count({ where }),
  ])

  return { items, page, limit, total }
}
