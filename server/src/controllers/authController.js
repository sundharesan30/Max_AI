import { loginUser, registerUser } from '../services/authService.js'
import { getUserProfile } from '../services/userService.js'
import { ok } from '../utils/responses.js'

export async function register(req, res) { return ok(res, await registerUser(req.validated.body), 201) }
export async function login(req, res) { return ok(res, await loginUser(req.validated.body)) }
export async function me(req, res) { return ok(res, await getUserProfile(req.user.id)) }
export async function logout(_req, res) { return ok(res, { loggedOut: true }) }
