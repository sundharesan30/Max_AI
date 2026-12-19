import { Router } from 'express'
import * as controller from '../controllers/academicController.js'
import { authenticate } from '../middleware/authenticate.js'
import { validate } from '../middleware/validate.js'
import { idParamsSchema } from '../validators/commonSchemas.js'
import {
  updateAcademicProfileSchema,
  createCourseSchema, updateCourseSchema,
  createSubjectSchema, updateSubjectSchema,
  createExamSchema, updateExamSchema,
  createSyllabusTopicSchema, updateSyllabusTopicSchema,
  extractSyllabusSchema, confirmSyllabusSchema,
  createCourseMaterialSchema, uploadCourseMaterialSchema, confirmMaterialExtractionSchema,
  createStudySessionSchema, updateStudySessionSchema,
  createDailyGoalSchema, updateDailyGoalSchema
} from '../validators/academicSchemas.js'

const router = Router()
router.use(authenticate)

// Academic Profile
router.get('/profile', controller.getProfile)
router.put('/profile', validate({ body: updateAcademicProfileSchema }), controller.upsertProfile)

// Overview
router.get('/overview', controller.getOverview)

// Courses
router.get('/courses', controller.listCourses)
router.post('/courses', validate({ body: createCourseSchema }), controller.createCourse)
router.patch('/courses/:id', validate({ params: idParamsSchema, body: updateCourseSchema }), controller.updateCourse)
router.delete('/courses/:id', validate({ params: idParamsSchema }), controller.removeCourse)

// Subjects
router.get('/subjects', controller.listSubjects)
router.post('/subjects', validate({ body: createSubjectSchema }), controller.createSubject)
router.patch('/subjects/:id', validate({ params: idParamsSchema, body: updateSubjectSchema }), controller.updateSubject)
router.delete('/subjects/:id', validate({ params: idParamsSchema }), controller.removeSubject)

// Exams
router.get('/exams', controller.listExams)
router.post('/exams', validate({ body: createExamSchema }), controller.createExam)
router.patch('/exams/:id', validate({ params: idParamsSchema, body: updateExamSchema }), controller.updateExam)
router.delete('/exams/:id', validate({ params: idParamsSchema }), controller.removeExam)

// Syllabus Topics
router.get('/syllabus', controller.listSyllabusTopics)
router.post('/syllabus', validate({ body: createSyllabusTopicSchema }), controller.createSyllabusTopic)
router.patch('/syllabus/:id', validate({ params: idParamsSchema, body: updateSyllabusTopicSchema }), controller.updateSyllabusTopic)
router.delete('/syllabus/:id', validate({ params: idParamsSchema }), controller.removeSyllabusTopic)

// Syllabus AI Extract & Confirm
router.post('/syllabus/extract-preview', validate({ body: extractSyllabusSchema }), controller.extractSyllabusPreview)
router.post('/syllabus/confirm-import', validate({ body: confirmSyllabusSchema }), controller.confirmSyllabusImport)

// Course Materials
router.get('/materials', controller.listCourseMaterials)
router.post('/materials', validate({ body: createCourseMaterialSchema }), controller.createCourseMaterial)
router.post('/materials/upload', validate({ body: uploadCourseMaterialSchema }), controller.uploadCourseMaterial)
router.get('/materials/:id/extraction', validate({ params: idParamsSchema }), controller.getMaterialExtraction)
router.post('/materials/:id/confirm', validate({ params: idParamsSchema, body: confirmMaterialExtractionSchema }), controller.confirmMaterialExtraction)
router.post('/materials/:id/retry', validate({ params: idParamsSchema }), controller.retryMaterialProcessing)
router.delete('/materials/:id', validate({ params: idParamsSchema }), controller.removeCourseMaterial)

// Study Sessions
router.get('/study-sessions', controller.listStudySessions)
router.post('/study-sessions', validate({ body: createStudySessionSchema }), controller.createStudySession)
router.patch('/study-sessions/:id', validate({ params: idParamsSchema, body: updateStudySessionSchema }), controller.updateStudySession)
router.delete('/study-sessions/:id', validate({ params: idParamsSchema }), controller.removeStudySession)

// Daily Goals
router.get('/daily-goals', controller.listDailyGoals)
router.post('/daily-goals', validate({ body: createDailyGoalSchema }), controller.createDailyGoal)
router.patch('/daily-goals/:id', validate({ params: idParamsSchema, body: updateDailyGoalSchema }), controller.updateDailyGoal)
router.delete('/daily-goals/:id', validate({ params: idParamsSchema }), controller.removeDailyGoal)

export default router
