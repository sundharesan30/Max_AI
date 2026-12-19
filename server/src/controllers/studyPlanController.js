import * as studyPlanService from '../services/studyPlanService.js'
import { noContent, ok } from '../utils/responses.js'

export async function generate(req, res) {
  const input = req.validated?.body || req.body
  const result = await studyPlanService.generateStudyPlan(req.user.id, input)
  return ok(res, result, 201)
}

export async function list(req, res) {
  const query = req.validated?.query || req.query
  const result = await studyPlanService.listStudyPlans(req.user.id, query)
  return ok(res, result)
}

export async function get(req, res) {
  const id = req.validated?.params?.id || req.params.id
  const result = await studyPlanService.getStudyPlan(req.user.id, id)
  return ok(res, result)
}

export async function update(req, res) {
  const id = req.validated?.params?.id || req.params.id
  const input = req.validated?.body || req.body
  const result = await studyPlanService.updateStudyPlan(req.user.id, id, input)
  return ok(res, result)
}

export async function updateItem(req, res) {
  const itemId = req.validated?.params?.itemId || req.params.itemId
  const input = req.validated?.body || req.body
  const result = await studyPlanService.updateStudyPlanItem(req.user.id, itemId, input)
  return ok(res, result)
}

export async function approve(req, res) {
  const id = req.validated?.params?.id || req.params.id
  const input = req.validated?.body || req.body
  const result = await studyPlanService.approveStudyPlan(req.user.id, id, input)
  return ok(res, result)
}

export async function regenerate(req, res) {
  const id = req.validated?.params?.id || req.params.id
  const input = req.validated?.body || req.body
  const result = await studyPlanService.regenerateStudyPlan(req.user.id, id, input)
  return ok(res, result)
}

export async function remove(req, res) {
  const id = req.validated?.params?.id || req.params.id
  await studyPlanService.deleteStudyPlan(req.user.id, id)
  return noContent(res)
}
