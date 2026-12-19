import * as notes from '../services/noteService.js'
import { noContent, ok } from '../utils/responses.js'

export async function list(req, res) { return ok(res, await notes.listNotes(req.user.id, req.validated.query)) }
export async function get(req, res) { return ok(res, await notes.getNote(req.user.id, req.validated.params.id)) }
export async function create(req, res) { return ok(res, await notes.createNote(req.user.id, req.validated.body), 201) }
export async function update(req, res) { return ok(res, await notes.updateNote(req.user.id, req.validated.params.id, req.validated.body)) }
export async function pin(req, res) { return ok(res, await notes.setNotePin(req.user.id, req.validated.params.id, req.validated.body.pinned)) }
export async function remove(req, res) { await notes.deleteNote(req.user.id, req.validated.params.id); return noContent(res) }
