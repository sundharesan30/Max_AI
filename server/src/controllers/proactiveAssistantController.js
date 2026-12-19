import { ok } from '../utils/responses.js'
import * as service from '../services/proactiveAssistantService.js'

export async function jobs(req, res) { return ok(res, await service.listProactiveJobs(req.user.id)) }
export async function createJob(req, res) { return ok(res, await service.createProactiveJob(req.user.id, req.validated.body), 201) }
export async function updateJob(req, res) { return ok(res, await service.updateProactiveJobStatus(req.user.id, req.validated.params.id, req.validated.body)) }
export async function cancelJob(req, res) { return ok(res, await service.cancelProactiveJob(req.user.id, req.validated.params.id)) }
export async function recover(req, res) { return ok(res, await service.recoverProactiveJobs(req.user.id)) }
export async function briefing(req, res) {
  return ok(res, await service.buildDailyBriefing(req.user.id, {
    includeWeather: req.validated.query.weather === 'true',
    includeNews: req.validated.query.news === 'true',
  }))
}
