import * as reminders from '../services/reminderService.js'
import { noContent, ok } from '../utils/responses.js'

export async function list(req, res) { return ok(res, await reminders.listReminders(req.user.id, req.validated.query)) }
export async function create(req, res) { return ok(res, await reminders.createReminder(req.user.id, req.validated.body), 201) }
export async function update(req, res) { return ok(res, await reminders.updateReminder(req.user.id, req.validated.params.id, req.validated.body)) }
export async function toggle(req, res) { return ok(res, await reminders.toggleReminder(req.user.id, req.validated.params.id, req.validated.body.enabled)) }
export async function remove(req, res) { await reminders.deleteReminder(req.user.id, req.validated.params.id); return noContent(res) }
