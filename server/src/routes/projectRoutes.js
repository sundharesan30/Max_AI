import { Router } from 'express'
import { authenticate } from '../middleware/authenticate.js'
import { validate } from '../middleware/validate.js'
import {
  createProjectSchema,
  projectParamsSchema,
  projectQuerySchema,
  updateProjectSchema,
} from '../validators/projectSchemas.js'
import * as service from '../services/projectService.js'
import { noContent, ok } from '../utils/responses.js'

const router = Router()
router.use(authenticate)

router.get('/', validate({ query: projectQuerySchema }), async (req, res) => {
  return ok(res, await service.listProjects(req.user.id, req.validated.query))
})

router.post('/', validate({ body: createProjectSchema }), async (req, res) => {
  return ok(res, await service.createProject(req.user.id, req.validated.body), 201)
})

router.get('/:id', validate({ params: projectParamsSchema }), async (req, res) => {
  return ok(res, await service.getProject(req.user.id, req.validated.params.id))
})

router.patch('/:id', validate({ params: projectParamsSchema, body: updateProjectSchema }), async (req, res) => {
  return ok(res, await service.updateProject(req.user.id, req.validated.params.id, req.validated.body))
})

router.delete('/:id', validate({ params: projectParamsSchema }), async (req, res) => {
  await service.deleteProject(req.user.id, req.validated.params.id)
  return noContent(res)
})

export default router
