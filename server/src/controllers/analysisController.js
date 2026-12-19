import * as analysis from '../services/analysisService.js'
import { ok } from '../utils/responses.js'

export async function getOverview(req, res) {
  const { period, customStart, customEnd } = req.validated.query
  return ok(res, await analysis.getAnalysisReport(req.user.id, period, customStart, customEnd))
}

export async function generateAIReport(req, res) {
  const { period, customStart, customEnd } = req.validated.body
  return ok(res, await analysis.generateAIAnalysisReport(req.user.id, period, customStart, customEnd))
}

export async function askAI(req, res) {
  const { period, customStart, customEnd, question } = req.validated.body
  return ok(res, await analysis.askAIAboutProgress(req.user.id, period, customStart, customEnd, question))
}
