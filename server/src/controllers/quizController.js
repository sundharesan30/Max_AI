import * as quizService from '../services/quizService.js'
import { ok, noContent } from '../utils/responses.js'

export async function generate(req, res) {
  const input = req.validated?.body || req.body
  const result = await quizService.createQuiz(req.user.id, input)
  return ok(res, result, 201)
}

export async function list(req, res) {
  const query = req.validated?.query || req.query
  const result = await quizService.listQuizzes(req.user.id, query)
  return ok(res, result)
}

export async function get(req, res) {
  const id = req.validated?.params?.id || req.params.id
  const result = await quizService.getQuiz(req.user.id, id)
  return ok(res, result)
}

export async function start(req, res) {
  const id = req.validated?.params?.id || req.params.id
  const result = await quizService.startQuiz(req.user.id, id)
  return ok(res, result)
}

export async function saveAnswer(req, res) {
  const id = req.validated?.params?.id || req.params.id
  const input = req.validated?.body || req.body
  const result = await quizService.recordAnswer(req.user.id, id, input)
  return ok(res, result)
}

export async function submit(req, res) {
  const id = req.validated?.params?.id || req.params.id
  const result = await quizService.submitQuiz(req.user.id, id)
  return ok(res, result)
}

export async function getResults(req, res) {
  const id = req.validated?.params?.id || req.params.id
  const result = await quizService.getQuiz(req.user.id, id)
  return ok(res, result)
}

export async function regenerate(req, res) {
  const id = req.validated?.params?.id || req.params.id
  const result = await quizService.regenerateQuizFromMistakes(req.user.id, id)
  return ok(res, result, 201)
}

export async function remove(req, res) {
  const id = req.validated?.params?.id || req.params.id
  await quizService.deleteQuiz(req.user.id, id)
  return noContent(res)
}
