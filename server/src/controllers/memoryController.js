import * as memoryService from '../services/memoryService.js'
import { noContent, ok } from '../utils/responses.js'

export async function list(req, res) {
  return ok(res, await memoryService.listMemories(req.user.id, req.validated.query))
}

export async function get(req, res) {
  return ok(res, await memoryService.getMemory(req.user.id, req.validated.params.id))
}

export async function create(req, res) {
  return ok(res, await memoryService.createMemory(req.user.id, req.validated.body), 201)
}

export async function update(req, res) {
  return ok(res, await memoryService.updateMemory(req.user.id, req.validated.params.id, req.validated.body))
}

export async function remove(req, res) {
  await memoryService.deleteMemory(req.user.id, req.validated.params.id)
  return noContent(res)
}

export async function clearAll(req, res) {
  return ok(res, await memoryService.deleteAllMemories(req.user.id))
}
