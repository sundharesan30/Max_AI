import { Router } from 'express'
import * as controller from '../controllers/noteController.js'
import { authenticate } from '../middleware/authenticate.js'
import { validate } from '../middleware/validate.js'
import { createNoteSchema, noteParamsSchema, noteQuerySchema, pinNoteSchema, updateNoteSchema } from '../validators/noteSchemas.js'

const router = Router()
router.use(authenticate)
router.get('/', validate({ query: noteQuerySchema }), controller.list)
router.get('/:id', validate({ params: noteParamsSchema }), controller.get)
router.post('/', validate({ body: createNoteSchema }), controller.create)
router.patch('/:id', validate({ params: noteParamsSchema, body: updateNoteSchema }), controller.update)
router.patch('/:id/pin', validate({ params: noteParamsSchema, body: pinNoteSchema }), controller.pin)
router.delete('/:id', validate({ params: noteParamsSchema }), controller.remove)
export default router
