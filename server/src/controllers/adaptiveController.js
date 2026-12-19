import * as recommendationService from '../services/adaptiveRecommendationService.js'
import * as eventService from '../services/learningEventService.js'
import * as adaptiveAiService from '../services/adaptiveAiService.js'
import { getPrisma } from '../config/database.js'
import { ok } from '../utils/responses.js'

export async function getProfile(req, res) {
  const data = await recommendationService.getAdaptiveOverview(req.user.id)
  return ok(res, data)
}

export async function listTopics(req, res) {
  const query = req.validated?.query || req.query || {}
  const { state, subjectId, search, limit = 50, page = 1 } = query
  const prisma = getPrisma()

  const where = { userId: req.user.id }
  if (state) where.state = state

  const profiles = await prisma.topicLearningProfile.findMany({
    where,
    include: {
      topic: {
        include: { subject: true },
      },
    },
    orderBy: [{ masteryScore: 'asc' }, { updatedAt: 'desc' }],
  })

  let filtered = profiles.map(eventService.formatProfilePayload)

  if (subjectId) {
    filtered = filtered.filter((p) => p.subjectId === subjectId)
  }
  if (search) {
    const s = search.toLowerCase()
    filtered = filtered.filter((p) => p.topicTitle.toLowerCase().includes(s) || p.subjectName.toLowerCase().includes(s))
  }

  const total = filtered.length
  const paginated = filtered.slice((page - 1) * limit, page * limit)

  return ok(res, {
    items: paginated,
    total,
    page: Number(page),
    limit: Number(limit),
  })
}

export async function getTopic(req, res) {
  const topicId = req.validated?.params?.topicId || req.params.topicId
  const profile = await eventService.getOrCreateTopicProfile(req.user.id, topicId)
  
  const prisma = getPrisma()
  const recentEvents = await prisma.learningEvent.findMany({
    where: { userId: req.user.id, topicId },
    orderBy: { createdAt: 'desc' },
    take: 10,
  })

  return ok(res, {
    profile: eventService.formatProfilePayload(profile),
    events: recentEvents,
  })
}

export async function getRecommendations(req, res) {
  const overview = await recommendationService.getAdaptiveOverview(req.user.id)
  const enrichedRecs = await adaptiveAiService.enhanceRecommendationsWithAi(req.user.id, overview.recommendations)

  return ok(res, {
    summary: overview.summary,
    recommendations: enrichedRecs,
    needsAttention: overview.needsAttention,
    strongAreas: overview.strongAreas,
  })
}

export async function recordEvent(req, res) {
  const input = req.validated?.body || req.body
  const result = await eventService.recordLearningEvent(req.user.id, input)
  return ok(res, result, 201)
}

export async function recalculate(req, res) {
  const results = await eventService.recalculateAllUserProfiles(req.user.id)
  return ok(res, { recalculatedCount: results.length, profiles: results })
}
