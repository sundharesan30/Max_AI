import * as academic from '../services/academicDataService.js'
import { noContent, ok } from '../utils/responses.js'

// --- Profile ---
export async function getProfile(req, res) {
  return ok(res, await academic.getAcademicProfile(req.user.id))
}

export async function upsertProfile(req, res) {
  return ok(res, await academic.upsertAcademicProfile(req.user.id, req.validated.body))
}

// --- Courses ---
export async function listCourses(req, res) {
  return ok(res, await academic.listCourses(req.user.id))
}

export async function createCourse(req, res) {
  return ok(res, await academic.createCourse(req.user.id, req.validated.body), 201)
}

export async function updateCourse(req, res) {
  return ok(res, await academic.updateCourse(req.user.id, req.validated.params.id, req.validated.body))
}

export async function removeCourse(req, res) {
  await academic.deleteCourse(req.user.id, req.validated.params.id)
  return noContent(res)
}

// --- Subjects ---
export async function listSubjects(req, res) {
  return ok(res, await academic.listSubjects(req.user.id))
}

export async function createSubject(req, res) {
  return ok(res, await academic.createSubject(req.user.id, req.validated.body), 201)
}

export async function updateSubject(req, res) {
  return ok(res, await academic.updateSubject(req.user.id, req.validated.params.id, req.validated.body))
}

export async function removeSubject(req, res) {
  await academic.deleteSubject(req.user.id, req.validated.params.id)
  return noContent(res)
}

// --- Exams ---
export async function listExams(req, res) {
  return ok(res, await academic.listExams(req.user.id))
}

export async function createExam(req, res) {
  return ok(res, await academic.createExam(req.user.id, req.validated.body), 201)
}

export async function updateExam(req, res) {
  return ok(res, await academic.updateExam(req.user.id, req.validated.params.id, req.validated.body))
}

export async function removeExam(req, res) {
  await academic.deleteExam(req.user.id, req.validated.params.id)
  return noContent(res)
}

// --- Syllabus Topics ---
export async function listSyllabusTopics(req, res) {
  return ok(res, await academic.listSyllabusTopics(req.user.id))
}

export async function createSyllabusTopic(req, res) {
  return ok(res, await academic.createSyllabusTopic(req.user.id, req.validated.body), 201)
}

export async function updateSyllabusTopic(req, res) {
  return ok(res, await academic.updateSyllabusTopic(req.user.id, req.validated.params.id, req.validated.body))
}

export async function removeSyllabusTopic(req, res) {
  await academic.deleteSyllabusTopic(req.user.id, req.validated.params.id)
  return noContent(res)
}

export async function extractSyllabusPreview(req, res) {
  return ok(res, await academic.extractSyllabusPreview(req.user.id, req.validated.body))
}

export async function confirmSyllabusImport(req, res) {
  return ok(res, await academic.confirmSyllabusImport(req.user.id, req.validated.body))
}

// --- Course Materials ---
export async function listCourseMaterials(req, res) {
  return ok(res, await academic.listCourseMaterials(req.user.id, req.query))
}

export async function createCourseMaterial(req, res) {
  return ok(res, await academic.createCourseMaterial(req.user.id, req.validated.body), 201)
}

export async function uploadCourseMaterial(req, res) {
  return ok(res, await academic.uploadAndIngestCourseMaterial(req.user.id, req.validated.body), 201)
}

export async function getMaterialExtraction(req, res) {
  return ok(res, await academic.getMaterialExtraction(req.user.id, req.validated.params.id))
}

export async function confirmMaterialExtraction(req, res) {
  return ok(res, await academic.confirmMaterialStructure(req.user.id, {
    materialId: req.validated.params.id,
    ...req.validated.body,
  }))
}

export async function retryMaterialProcessing(req, res) {
  return ok(res, await academic.retryMaterialProcessing(req.user.id, req.validated.params.id))
}

export async function removeCourseMaterial(req, res) {
  await academic.deleteCourseMaterial(req.user.id, req.validated.params.id)
  return noContent(res)
}

// --- Study Sessions ---
export async function listStudySessions(req, res) {
  return ok(res, await academic.listStudySessions(req.user.id))
}

export async function createStudySession(req, res) {
  return ok(res, await academic.createStudySession(req.user.id, req.validated.body), 201)
}

export async function updateStudySession(req, res) {
  return ok(res, await academic.updateStudySession(req.user.id, req.validated.params.id, req.validated.body))
}

export async function removeStudySession(req, res) {
  await academic.deleteStudySession(req.user.id, req.validated.params.id)
  return noContent(res)
}

// --- Daily Goals ---
export async function listDailyGoals(req, res) {
  return ok(res, await academic.listDailyGoals(req.user.id))
}

export async function createDailyGoal(req, res) {
  return ok(res, await academic.createDailyGoal(req.user.id, req.validated.body), 201)
}

export async function updateDailyGoal(req, res) {
  return ok(res, await academic.updateDailyGoal(req.user.id, req.validated.params.id, req.validated.body))
}

export async function removeDailyGoal(req, res) {
  await academic.deleteDailyGoal(req.user.id, req.validated.params.id)
  return noContent(res)
}

// --- Overview ---
export async function getOverview(req, res) {
  return ok(res, await academic.getAcademicOverview(req.user.id))
}
