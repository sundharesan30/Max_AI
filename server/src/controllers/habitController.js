import * as habits from '../services/habitService.js'
import { noContent, ok } from '../utils/responses.js'

export async function list(req, res) { return ok(res, await habits.listHabits(req.user.id)) }
export async function create(req, res) { return ok(res, await habits.createHabit(req.user.id, req.validated.body), 201) }
export async function update(req, res) { return ok(res, await habits.updateHabit(req.user.id, req.validated.params.id, req.validated.body)) }
export async function remove(req, res) { await habits.deleteHabit(req.user.id, req.validated.params.id); return noContent(res) }
export async function complete(req, res) { return ok(res, await habits.completeHabit(req.user.id, req.validated.params.id, req.validated.body.date), 201) }
export async function undo(req, res) { await habits.undoHabitCompletion(req.user.id, req.validated.params.id, req.validated.params.date); return noContent(res) }
