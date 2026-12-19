import {
  createCalendarActivity,
  deleteCalendarActivity,
  listCalendarActivities,
} from '../services/calendarActivityService.js'
import { ok } from '../utils/responses.js'

export async function list(req, res) {
  return ok(res, await listCalendarActivities(req.user.id, req.validated.query))
}

export async function create(req, res) {
  return ok(res, await createCalendarActivity(req.user.id, req.validated.body), 201)
}

export async function remove(req, res) {
  await deleteCalendarActivity(req.user.id, req.validated.params.id)
  return ok(res, { deleted: true })
}
