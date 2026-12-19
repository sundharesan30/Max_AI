import * as tasks from '../services/taskService.js'
import { noContent, ok } from '../utils/responses.js'

export async function list(req, res) { return ok(res, await tasks.listTasks(req.user.id, req.validated.query)) }
export async function get(req, res) { return ok(res, await tasks.getTask(req.user.id, req.validated.params.id)) }
export async function create(req, res) { return ok(res, await tasks.createTask(req.user.id, req.validated.body), 201) }
export async function update(req, res) { return ok(res, await tasks.updateTask(req.user.id, req.validated.params.id, req.validated.body)) }
export async function complete(req, res) { return ok(res, await tasks.setTaskComplete(req.user.id, req.validated.params.id, req.validated.body.completed)) }
export async function remove(req, res) { await tasks.deleteTask(req.user.id, req.validated.params.id); return noContent(res) }
