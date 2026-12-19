import { getPrisma } from '../config/database.js'
import { ApiError, notFound } from '../utils/apiError.js'
import {
  calculateChecksum,
  extractAcademicStructure,
  autoMapCourseAndSubject,
} from './materialExtractionService.js'
import { ingestAssistantDocument } from './documentRagService.js'

// --- Academic Profile ---
export async function getAcademicProfile(userId) {
  const prisma = getPrisma()
  let profile = await prisma.academicProfile.findUnique({ where: { userId } })
  if (!profile) {
    profile = await prisma.academicProfile.create({
      data: {
        userId,
        collegeName: '',
        degree: '',
        department: '',
        year: '',
        semester: '',
        academicYear: '',
        section: '',
        batch: ''
      }
    })
  }
  return profile
}

export async function upsertAcademicProfile(userId, input) {
  const prisma = getPrisma()
  return prisma.academicProfile.upsert({
    where: { userId },
    create: { ...input, userId },
    update: input
  })
}

// --- Courses ---
export async function listCourses(userId) {
  return getPrisma().course.findMany({
    where: { userId },
    include: {
      subjects: true,
      materials: true,
      _count: { select: { subjects: true, materials: true, studySessions: true } }
    },
    orderBy: { createdAt: 'asc' }
  })
}

export async function createCourse(userId, input) {
  return getPrisma().course.create({
    data: { ...input, userId }
  })
}

export async function updateCourse(userId, id, input) {
  const prisma = getPrisma()
  const exists = await prisma.course.findFirst({ where: { id, userId } })
  if (!exists) throw notFound('Course')
  return prisma.course.update({
    where: { id },
    data: input
  })
}

export async function deleteCourse(userId, id) {
  const prisma = getPrisma()
  const exists = await prisma.course.findFirst({ where: { id, userId } })
  if (!exists) throw notFound('Course')
  return prisma.course.delete({ where: { id } })
}

// --- Subjects ---
export async function listSubjects(userId) {
  return getPrisma().subject.findMany({
    where: { userId },
    include: {
      course: true,
      syllabusTopics: true,
      exams: true,
      materials: true,
      _count: { select: { syllabusTopics: true, studySessions: true, quizzes: true } }
    },
    orderBy: { name: 'asc' }
  })
}

export async function createSubject(userId, input) {
  const prisma = getPrisma()
  const data = { ...input }
  if (data.courseId && typeof data.courseId === 'string' && data.courseId.trim()) {
    const courseExists = await prisma.course.findFirst({ where: { id: data.courseId, userId } })
    if (!courseExists) throw new ApiError('Course not found or access denied', 400)
  } else {
    data.courseId = null
  }
  return prisma.subject.create({
    data: { ...data, userId }
  })
}

export async function updateSubject(userId, id, input) {
  const prisma = getPrisma()
  const exists = await prisma.subject.findFirst({ where: { id, userId } })
  if (!exists) throw notFound('Subject')
  const data = { ...input }
  if (data.courseId && typeof data.courseId === 'string' && data.courseId.trim()) {
    const courseExists = await prisma.course.findFirst({ where: { id: data.courseId, userId } })
    if (!courseExists) throw new ApiError('Course not found or access denied', 400)
  } else if ('courseId' in data) {
    data.courseId = null
  }
  return prisma.subject.update({
    where: { id },
    data
  })
}

export async function deleteSubject(userId, id) {
  const prisma = getPrisma()
  const exists = await prisma.subject.findFirst({ where: { id, userId } })
  if (!exists) throw notFound('Subject')
  return prisma.subject.delete({ where: { id } })
}

// --- Exams ---
export async function listExams(userId) {
  return getPrisma().exam.findMany({
    where: { userId },
    include: { subject: true },
    orderBy: { examDate: 'asc' }
  })
}

export async function createExam(userId, input) {
  const prisma = getPrisma()
  const subjectExists = await prisma.subject.findFirst({ where: { id: input.subjectId, userId } })
  if (!subjectExists) throw new ApiError('Subject not found or access denied', 400)
  
  return prisma.exam.create({
    data: {
      ...input,
      examDate: new Date(input.examDate),
      userId
    }
  })
}

export async function updateExam(userId, id, input) {
  const prisma = getPrisma()
  const exists = await prisma.exam.findFirst({ where: { id, userId } })
  if (!exists) throw notFound('Exam')
  
  if (input.subjectId) {
    const subjectExists = await prisma.subject.findFirst({ where: { id: input.subjectId, userId } })
    if (!subjectExists) throw new ApiError('Subject not found or access denied', 400)
  }

  const data = { ...input }
  if (data.examDate) data.examDate = new Date(data.examDate)

  return prisma.exam.update({
    where: { id },
    data
  })
}

export async function deleteExam(userId, id) {
  const prisma = getPrisma()
  const exists = await prisma.exam.findFirst({ where: { id, userId } })
  if (!exists) throw notFound('Exam')
  return prisma.exam.delete({ where: { id } })
}

// --- Syllabus Topics ---
export async function listSyllabusTopics(userId) {
  return getPrisma().syllabusTopic.findMany({
    where: { userId },
    include: { subject: true, learningProfiles: true },
    orderBy: [{ subjectId: 'asc' }, { unit: 'asc' }, { topicOrder: 'asc' }, { title: 'asc' }]
  })
}

export async function createSyllabusTopic(userId, input) {
  const prisma = getPrisma()
  const subjectExists = await prisma.subject.findFirst({ where: { id: input.subjectId, userId } })
  if (!subjectExists) throw new ApiError('Subject not found or access denied', 400)

  return prisma.syllabusTopic.create({
    data: {
      ...input,
      userId
    }
  })
}

export async function updateSyllabusTopic(userId, id, input) {
  const prisma = getPrisma()
  const exists = await prisma.syllabusTopic.findFirst({ where: { id, userId } })
  if (!exists) throw notFound('SyllabusTopic')

  if (input.subjectId) {
    const subjectExists = await prisma.subject.findFirst({ where: { id: input.subjectId, userId } })
    if (!subjectExists) throw new ApiError('Subject not found or access denied', 400)
  }

  const data = { ...input }
  if ('completed' in data) {
    data.completedAt = data.completed ? new Date() : null
  }

  return prisma.syllabusTopic.update({
    where: { id },
    data
  })
}

export async function deleteSyllabusTopic(userId, id) {
  const prisma = getPrisma()
  const exists = await prisma.syllabusTopic.findFirst({ where: { id, userId } })
  if (!exists) throw notFound('SyllabusTopic')
  return prisma.syllabusTopic.delete({ where: { id } })
}

// --- AI Syllabus Extract Preview & Confirm ---
export async function extractSyllabusPreview(userId, { documentId, text, subjectName }) {
  const prisma = getPrisma()
  let sourceText = text || ''

  if (documentId) {
    const doc = await prisma.assistantDocument.findFirst({
      where: { id: documentId, userId },
      include: { chunks: { orderBy: { chunkIndex: 'asc' } } }
    })
    if (!doc) throw notFound('AssistantDocument')
    sourceText = doc.chunks.map((c) => c.content).join('\n\n')
  }

  if (!sourceText.trim()) {
    throw new ApiError('No readable syllabus text found', 400)
  }

  // Deterministically parse units and topics from syllabus text
  const lines = sourceText.split(/\r?\n/).map((l) => l.trim()).filter(Boolean)
  const unitsMap = new Map()
  let currentUnit = 'UNIT I — INTRODUCTION'

  for (const line of lines) {
    const unitMatch = line.match(/^(UNIT|MODULE|CHAPTER)\s+([IVXLCDM\d]+)[:\s-]*(.*)/i)
    if (unitMatch) {
      currentUnit = `${unitMatch[1].toUpperCase()} ${unitMatch[2]} — ${unitMatch[3].trim() || 'General'}`
      if (!unitsMap.has(currentUnit)) unitsMap.set(currentUnit, [])
      continue
    }
    if (!unitsMap.has(currentUnit)) unitsMap.set(currentUnit, [])

    // Topic line identification
    if (line.length >= 3 && line.length <= 150 && !line.startsWith('http') && !/^Page\s+\d+/i.test(line)) {
      const topicTitle = line.replace(/^[\d.\-*•\s]+/, '').trim()
      if (topicTitle.length > 2 && !unitsMap.get(currentUnit).some((t) => t.title === topicTitle)) {
        unitsMap.get(currentUnit).push({
          title: topicTitle,
          description: `Extracted topic from ${subjectName || 'Syllabus'}`,
          estimatedMinutes: 45
        })
      }
    }
  }

  // Fallback unit if no structured units detected
  if (unitsMap.size === 0 || Array.from(unitsMap.values()).every((arr) => arr.length === 0)) {
    const defaultUnit = 'UNIT I — CORE CONCEPTS'
    unitsMap.set(defaultUnit, [
      { title: 'Overview & Definitions', description: 'Fundamental concepts', estimatedMinutes: 45 },
      { title: 'Key Principles & Frameworks', description: 'Core topics', estimatedMinutes: 45 },
      { title: 'Practical Applications', description: 'Applied problem solving', estimatedMinutes: 60 }
    ])
  }

  const units = Array.from(unitsMap.entries()).map(([unitName, topics]) => ({
    unitName,
    topics: topics.length ? topics : [{ title: 'Overview Topics', description: 'Syllabus unit topics', estimatedMinutes: 45 }]
  }))

  const totalTopics = units.reduce((sum, u) => sum + u.topics.length, 0)

  return {
    subjectName: subjectName || 'Extracted Subject',
    unitsCount: units.length,
    topicsCount: totalTopics,
    confidence: Math.min(96, Math.max(75, 60 + totalTopics * 2)),
    units
  }
}

export async function confirmSyllabusImport(userId, { subjectId, units }) {
  const prisma = getPrisma()
  const subject = await prisma.subject.findFirst({ where: { id: subjectId, userId } })
  if (!subject) throw notFound('Subject')

  const createdTopics = []
  let topicOrder = 0

  for (const unitItem of units) {
    for (const topicItem of unitItem.topics) {
      topicOrder += 1
      const created = await prisma.syllabusTopic.create({
        data: {
          subjectId,
          userId,
          unit: unitItem.unitName,
          title: topicItem.title,
          description: topicItem.description || null,
          estimatedMinutes: topicItem.estimatedMinutes || 45,
          topicOrder
        }
      })
      createdTopics.push(created)
    }
  }

  return {
    subjectId,
    importedCount: createdTopics.length,
    topics: createdTopics
  }
}

// --- Course Materials ---
export async function listCourseMaterials(userId, filters = {}) {
  const where = { userId }
  if (filters.subjectId) where.subjectId = filters.subjectId
  if (filters.courseId) where.courseId = filters.courseId
  if (filters.type) where.type = filters.type

  return getPrisma().courseMaterial.findMany({
    where,
    include: {
      course: true,
      subject: true,
      topic: true,
      document: true,
      derivedTopics: true,
    },
    orderBy: { createdAt: 'desc' },
  })
}

export async function uploadAndIngestCourseMaterial(userId, input) {
  const prisma = getPrisma()
  const checksum = input.checksum || calculateChecksum(input.text)

  // Deduplication check
  const duplicate = await prisma.courseMaterial.findFirst({
    where: { userId, checksum },
    include: { course: true, subject: true, topic: true, document: true, derivedTopics: true },
  })

  if (duplicate && duplicate.processingStatus === 'READY') {
    return {
      duplicate: true,
      material: duplicate,
      message: 'This material has already been uploaded and indexed.',
    }
  }

  // Auto-map course and subject if hints exist
  const mapping = await autoMapCourseAndSubject(userId, {
    detectedCourseName: '',
    detectedSubjectName: '',
  })

  let finalCourseId = input.courseId || mapping.matchedCourseId
  let finalSubjectId = input.subjectId || mapping.matchedSubjectId

  // Index into RAG / AssistantDocument
  let documentId = null
  try {
    const docRes = await ingestAssistantDocument(userId, {
      name: input.originalFileName || input.title,
      mimeType: input.mimeType || 'application/pdf',
      size: input.fileSize || Buffer.byteLength(input.text, 'utf8'),
      text: input.text,
    }, prisma)
    documentId = docRes.id
  } catch (err) {
    console.warn('RAG document ingestion warning (will continue material tracking):', err.message)
  }

  // Create or update CourseMaterial record in EXTRACTING state
  let material = duplicate
  if (!material) {
    material = await prisma.courseMaterial.create({
      data: {
        userId,
        title: input.title,
        originalFileName: input.originalFileName,
        mimeType: input.mimeType,
        fileSize: input.fileSize,
        type: 'UPLOAD',
        checksum,
        courseId: finalCourseId,
        subjectId: finalSubjectId,
        unit: input.unit || null,
        documentId,
        processingStatus: 'CLASSIFYING',
        processingProgress: 60,
        extractedBlocks: input.blocks || [],
      },
    })
  } else {
    material = await prisma.courseMaterial.update({
      where: { id: material.id },
      data: {
        documentId,
        processingStatus: 'CLASSIFYING',
        processingProgress: 60,
        extractedBlocks: input.blocks || [],
      },
    })
  }

  // Run AI structure classification
  try {
    let subjectHint = ''
    if (finalSubjectId) {
      const s = await prisma.subject.findUnique({ where: { id: finalSubjectId } })
      if (s) subjectHint = s.name
    }
    const detectedStructure = await extractAcademicStructure({
      text: input.text,
      blocks: input.blocks || [],
      fileName: input.originalFileName || input.title,
      subjectHint,
    })

    // If auto-mapping found better matches from detected structure
    if (!finalSubjectId && detectedStructure.subject?.name) {
      const secondaryMapping = await autoMapCourseAndSubject(userId, {
        detectedCourseName: detectedStructure.course?.name,
        detectedSubjectName: detectedStructure.subject?.name,
      })
      if (secondaryMapping.matchedSubjectId) finalSubjectId = secondaryMapping.matchedSubjectId
      if (secondaryMapping.matchedCourseId) finalCourseId = secondaryMapping.matchedCourseId
    }

    material = await prisma.courseMaterial.update({
      where: { id: material.id },
      data: {
        courseId: finalCourseId,
        subjectId: finalSubjectId,
        detectedStructure,
        processingStatus: 'CLASSIFYING',
        processingProgress: 85,
      },
      include: { course: true, subject: true, topic: true, document: true, derivedTopics: true },
    })

    return {
      duplicate: false,
      material,
      detectedStructure,
      suggestedMapping: {
        courseId: finalCourseId,
        subjectId: finalSubjectId,
      },
    }
  } catch (err) {
    await prisma.courseMaterial.update({
      where: { id: material.id },
      data: {
        processingStatus: 'FAILED',
        processingError: err.message || 'Failed to classify academic structure',
      },
    })
    throw err
  }
}

export async function confirmMaterialStructure(userId, { materialId, courseId, subjectId, newSubjectName, units }) {
  const prisma = getPrisma()
  const material = await prisma.courseMaterial.findFirst({
    where: { id: materialId, userId },
  })
  if (!material) throw notFound('CourseMaterial')

  let resolvedSubjectId = subjectId

  if (courseId) {
    const course = await prisma.course.findFirst({ where: { id: courseId, userId } })
    if (!course) throw notFound('Course')
  }

  if (!resolvedSubjectId || resolvedSubjectId === '__new__') {
    if (!newSubjectName || !newSubjectName.trim()) {
      throw new ApiError('Either an existing subjectId or newSubjectName must be provided', 400)
    }
  } else {
    const existingSubject = await prisma.subject.findFirst({
      where: { id: resolvedSubjectId, userId },
    })
    if (!existingSubject) throw notFound('Subject')
  }

  // Create derived syllabus topics
  const createdTopics = []
  let topicOrder = 0

  await prisma.$transaction(async (tx) => {
    if (!resolvedSubjectId || resolvedSubjectId === '__new__') {
      const createdSub = await tx.subject.create({
        data: {
          userId,
          name: newSubjectName.trim(),
          courseId: courseId || null,
        },
      })
      resolvedSubjectId = createdSub.id
    }

    for (const unitItem of units) {
      for (const topicItem of unitItem.topics) {
        topicOrder += 1
        const created = await tx.syllabusTopic.create({
          data: {
            userId,
            subjectId: resolvedSubjectId,
            unit: unitItem.unitName,
            title: topicItem.title,
            description: topicItem.description || `Syllabus topic from ${material.title}`,
            sourceMaterialId: material.id,
            sourceLocation: topicItem.sourceLocation || (material.originalFileName ? `${material.originalFileName}` : null),
            estimatedMinutes: topicItem.estimatedMinutes || 45,
            topicOrder,
            subtopics: {
              ...(typeof topicItem.subtopics === 'object' && topicItem.subtopics !== null ? topicItem.subtopics : {}),
              provenance: topicItem.provenance || 'USER_CONFIRMED',
              confidence: topicItem.confidence ?? 0.9,
              sourceReferences: topicItem.sourceReferences || [],
            },
          },
        })
        createdTopics.push(created)
      }
    }

    // Update material to READY
    await tx.courseMaterial.update({
      where: { id: material.id },
      data: {
        subjectId: resolvedSubjectId,
        courseId: courseId || null,
        processingStatus: 'READY',
        processingProgress: 100,
        processingError: null,
        processedAt: new Date(),
      },
    })
  })

  const updatedMaterial = await prisma.courseMaterial.findUnique({
    where: { id: material.id },
    include: { course: true, subject: true, derivedTopics: true, document: true },
  })

  return {
    material: updatedMaterial,
    createdTopicsCount: createdTopics.length,
    topics: createdTopics,
  }
}

export async function getMaterialExtraction(userId, materialId) {
  const prisma = getPrisma()
  const material = await prisma.courseMaterial.findFirst({
    where: { id: materialId, userId },
    include: {
      course: true,
      subject: true,
      derivedTopics: true,
      document: {
        select: { id: true, name: true, characterCount: true, byteSize: true, _count: { select: { chunks: true } } },
      },
    },
  })
  if (!material) throw notFound('CourseMaterial')

  return {
    id: material.id,
    title: material.title,
    originalFileName: material.originalFileName,
    processingStatus: material.processingStatus,
    processingProgress: material.processingProgress,
    processingError: material.processingError,
    detectedStructure: material.detectedStructure,
    extractedBlocksCount: Array.isArray(material.extractedBlocks) ? material.extractedBlocks.length : 0,
    derivedTopics: material.derivedTopics,
    subject: material.subject,
    course: material.course,
    document: material.document,
  }
}

export async function retryMaterialProcessing(userId, materialId) {
  const prisma = getPrisma()
  const material = await prisma.courseMaterial.findFirst({
    where: { id: materialId, userId },
    include: { document: { include: { chunks: { orderBy: { chunkIndex: 'asc' } } } } },
  })
  if (!material) throw notFound('CourseMaterial')

  let text = ''
  if (material.document?.chunks?.length) {
    text = material.document.chunks.map((c) => c.content).join('\n\n')
  } else if (Array.isArray(material.extractedBlocks)) {
    text = material.extractedBlocks.map((b) => b.text).join('\n\n')
  }

  if (!text) {
    throw new ApiError('No saved text available to retry processing. Please upload the file again.', 400)
  }

  await prisma.courseMaterial.update({
    where: { id: material.id },
    data: { processingStatus: 'CLASSIFYING', processingProgress: 50, processingError: null },
  })

  try {
    const detectedStructure = await extractAcademicStructure({
      text,
      blocks: Array.isArray(material.extractedBlocks) ? material.extractedBlocks : [],
      fileName: material.originalFileName || material.title,
      subjectHint: material.subject?.name || '',
    })

    const updated = await prisma.courseMaterial.update({
      where: { id: material.id },
      data: {
        detectedStructure,
        processingStatus: 'CLASSIFYING',
        processingProgress: 85,
        processingError: null,
      },
      include: { course: true, subject: true, derivedTopics: true, document: true },
    })

    return {
      material: updated,
      detectedStructure,
    }
  } catch (err) {
    await prisma.courseMaterial.update({
      where: { id: material.id },
      data: { processingStatus: 'FAILED', processingError: err.message || 'Retry extraction failed' },
    })
    throw err
  }
}

export async function createCourseMaterial(userId, input) {
  const prisma = getPrisma()
  const data = { ...input }

  if (data.subjectId && typeof data.subjectId === 'string' && data.subjectId.trim()) {
    const subExists = await prisma.subject.findFirst({ where: { id: data.subjectId, userId } })
    if (!subExists) throw new ApiError('Subject not found or access denied', 400)
  } else {
    data.subjectId = null
  }

  if (data.courseId && typeof data.courseId === 'string' && data.courseId.trim()) {
    const courseExists = await prisma.course.findFirst({ where: { id: data.courseId, userId } })
    if (!courseExists) throw new ApiError('Course not found or access denied', 400)
  } else {
    data.courseId = null
  }

  if (!data.topicId || typeof data.topicId !== 'string' || !data.topicId.trim()) {
    data.topicId = null
  }
  if (!data.documentId || typeof data.documentId !== 'string' || !data.documentId.trim()) {
    data.documentId = null
  }

  return prisma.courseMaterial.create({
    data: {
      ...data,
      userId,
    },
  })
}

export async function deleteCourseMaterial(userId, id) {
  const prisma = getPrisma()
  const exists = await prisma.courseMaterial.findFirst({ where: { id, userId } })
  if (!exists) throw notFound('CourseMaterial')
  return prisma.courseMaterial.delete({ where: { id } })
}

// --- Study Sessions ---
export async function listStudySessions(userId) {
  return getPrisma().studySession.findMany({
    where: { userId },
    include: { subject: true, course: true, topic: true },
    orderBy: { startedAt: 'desc' }
  })
}

export async function createStudySession(userId, input) {
  const prisma = getPrisma()
  const data = { ...input }
  const subjectExists = await prisma.subject.findFirst({ where: { id: data.subjectId, userId } })
  if (!subjectExists) throw new ApiError('Subject not found or access denied', 400)

  if (data.topicId && typeof data.topicId === 'string' && data.topicId.trim()) {
    const topicExists = await prisma.syllabusTopic.findFirst({ where: { id: data.topicId, subjectId: data.subjectId, userId } })
    if (!topicExists) throw new ApiError('SyllabusTopic not found or access denied for this subject', 400)
  } else {
    data.topicId = null
  }

  if (!data.courseId || typeof data.courseId !== 'string' || !data.courseId.trim()) {
    data.courseId = null
  }

  const startedAt = new Date(data.startedAt)
  const endedAt = new Date(data.endedAt)
  const duration = Math.round((endedAt.getTime() - startedAt.getTime()) / (1000 * 60))

  return prisma.studySession.create({
    data: {
      ...data,
      startedAt,
      endedAt,
      duration: duration > 0 ? duration : 0,
      userId
    }
  })
}

export async function updateStudySession(userId, id, input) {
  const prisma = getPrisma()
  const exists = await prisma.studySession.findFirst({ where: { id, userId } })
  if (!exists) throw notFound('StudySession')

  if (input.subjectId) {
    const subjectExists = await prisma.subject.findFirst({ where: { id: input.subjectId, userId } })
    if (!subjectExists) throw new ApiError('Subject not found or access denied', 400)
  }

  const data = { ...input }
  let started = exists.startedAt
  let ended = exists.endedAt

  if (data.startedAt) {
    data.startedAt = new Date(data.startedAt)
    started = data.startedAt
  }
  if (data.endedAt) {
    data.endedAt = new Date(data.endedAt)
    ended = data.endedAt
  }

  if (data.startedAt || data.endedAt) {
    const duration = Math.round((new Date(ended).getTime() - new Date(started).getTime()) / (1000 * 60))
    data.duration = duration > 0 ? duration : 0
  }

  return prisma.studySession.update({
    where: { id },
    data
  })
}

export async function deleteStudySession(userId, id) {
  const prisma = getPrisma()
  const exists = await prisma.studySession.findFirst({ where: { id, userId } })
  if (!exists) throw notFound('StudySession')
  return prisma.studySession.delete({ where: { id } })
}

// --- Daily Goals ---
export async function listDailyGoals(userId) {
  return getPrisma().dailyGoal.findMany({
    where: { userId },
    orderBy: [{ date: 'desc' }, { createdAt: 'desc' }]
  })
}

export async function createDailyGoal(userId, input) {
  return getPrisma().dailyGoal.create({
    data: {
      ...input,
      date: new Date(input.date),
      userId
    }
  })
}

export async function updateDailyGoal(userId, id, input) {
  const prisma = getPrisma()
  const exists = await prisma.dailyGoal.findFirst({ where: { id, userId } })
  if (!exists) throw notFound('DailyGoal')

  const data = { ...input }
  if (data.date) data.date = new Date(data.date)
  if ('completed' in data) {
    data.completedAt = data.completed ? new Date() : null
  }

  return prisma.dailyGoal.update({
    where: { id },
    data
  })
}

export async function deleteDailyGoal(userId, id) {
  const prisma = getPrisma()
  const exists = await prisma.dailyGoal.findFirst({ where: { id, userId } })
  if (!exists) throw notFound('DailyGoal')
  return prisma.dailyGoal.delete({ where: { id } })
}

// --- Aggregated Academic Overview ---
export async function getAcademicOverview(userId) {
  const prisma = getPrisma()
  const profile = await getAcademicProfile(userId)
  const courses = await listCourses(userId)
  const subjects = await listSubjects(userId)
  const topics = await listSyllabusTopics(userId)
  const sessions = await listStudySessions(userId)
  const exams = await listExams(userId)
  const profiles = await prisma.topicLearningProfile.findMany({ where: { userId } })

  const now = new Date()
  const todayKey = now.toISOString().slice(0, 10)
  const todaySessions = sessions.filter((s) => new Date(s.startedAt).toISOString().slice(0, 10) === todayKey)
  const todayStudyMinutes = todaySessions.reduce((sum, s) => sum + s.duration, 0)

  // Subject health calculation
  const subjectHealthMap = subjects.map((sub) => {
    const subTopics = topics.filter((t) => t.subjectId === sub.id)
    const completedTopics = subTopics.filter((t) => t.completed).length
    const syllabusPct = subTopics.length > 0 ? Math.round((completedTopics / subTopics.length) * 100) : 0
    const subProfiles = profiles.filter((p) => subTopics.some((t) => t.id === p.topicId))
    const avgMastery = subProfiles.length > 0 ? Math.round(subProfiles.reduce((sum, p) => sum + p.masteryScore, 0) / subProfiles.length) : 0
    const subSessions = sessions.filter((s) => s.subjectId === sub.id)
    const totalMinutes = subSessions.reduce((sum, s) => sum + s.duration, 0)

    const healthScore = Math.round((syllabusPct * 0.4) + (avgMastery * 0.4) + (Math.min(100, (totalMinutes / 300) * 100) * 0.2))

    return {
      subjectId: sub.id,
      name: sub.name,
      code: sub.code,
      color: sub.color || '#22d3ee',
      syllabusPct,
      avgMastery,
      totalMinutes,
      healthScore,
      status: healthScore >= 75 ? 'EXCELLENT' : healthScore >= 50 ? 'GOOD' : 'NEEDS_ATTENTION'
    }
  })

  // GitHub-style heatmap data (last 30 days)
  const heatmap = []
  for (let i = 29; i >= 0; i--) {
    const d = new Date(now)
    d.setDate(d.getDate() - i)
    const dateStr = d.toISOString().slice(0, 10)
    const daySessions = sessions.filter((s) => new Date(s.startedAt).toISOString().slice(0, 10) === dateStr)
    const minutes = daySessions.reduce((sum, s) => sum + s.duration, 0)
    heatmap.push({
      date: dateStr,
      minutes,
      level: minutes > 180 ? 4 : minutes > 120 ? 3 : minutes > 60 ? 2 : minutes > 0 ? 1 : 0
    })
  }

  const overallSyllabusPct = topics.length > 0 ? Math.round((topics.filter((t) => t.completed).length / topics.length) * 100) : 0
  const overallMastery = profiles.length > 0 ? Math.round(profiles.reduce((sum, p) => sum + p.masteryScore, 0) / profiles.length) : 0

  return {
    profile,
    coursesCount: courses.length,
    subjectsCount: subjects.length,
    topicsCount: topics.length,
    overallSyllabusPct,
    overallMastery,
    todayStudyMinutes,
    subjectHealthMap,
    heatmap,
    upcomingExams: exams.slice(0, 5)
  }
}

