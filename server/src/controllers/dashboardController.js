import { getDashboard, getProgress } from '../services/dashboardService.js'
import { ok } from '../utils/responses.js'

export async function dashboard(req, res) { return ok(res, await getDashboard(req.user.id)) }
export async function progress(req, res) { return ok(res, await getProgress(req.user.id, req.validated.query.range)) }
