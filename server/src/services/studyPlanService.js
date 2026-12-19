import { getPrisma } from '../config/database.js'
import { ApiError, notFound } from '../utils/apiError.js'
import { calculateSyllabusProgress } from './analyticsEngine.js'
import {
  generateDeterministicDailyPlan,
  generateDeterministicWeeklyPlan,
  generateDeterministicExamPrepPlan,
} from './studyPlanEngine.js'
import { enhancePlanWithAi } from './studyPlanAiService.js'

/**
 * Generates and saves a new Study Plan for the user
 */
export async function generateStudyPlan(userId, options = {}) {
  const prisma = getPrisma()
  const {
    mode = 'DAILY',
    startDate = new Date().toISOString().slice(0, 10),
    availableMinutesPerDay = 180,
    examId = null,
    preferredTime = 'Evening',
  } = options

  // Fetch all user academic context
  const [subjects, syllabusTopics, exams, studySessions] = await Promise.all([
    prisma.subject.findMany({ where: { userId }, orderBy: { name: 'asc' } }),
    prisma.syllabusTopic.findMany({ where: { userId } }),
    prisma.exam.findMany({ where: { userId }, orderBy: { examDate: 'asc' } }),
    prisma.studySession.findMany({
      where: { userId },
      orderBy: { startedAt: 'desc' },
      take: 100,
    }),
  ])

  if (subjects.length === 0) {
    throw new ApiError('No academic subjects found. Add at least one subject before generating a study plan.', 400)
  }

  const syllabusProgress = calculateSyllabusProgress(subjects, syllabusTopics)

  // 1. Generate Deterministic Plan
  let planBlueprint
  if (mode === 'WEEKLY') {
    planBlueprint = generateDeterministicWeeklyPlan({
      startDateStr: startDate,
      availableMinutesPerDay,
      subjects,
      syllabusTopics,
      exams,
      syllabusProgress,
      recentStudySessions: studySessions,
      preferredTime,
    })
  } else if (mode === 'EXAM_PREP') {
    if (!examId) {
      throw new ApiError('Exam ID is required for Exam Preparation mode', 400)
    }
    planBlueprint = generateDeterministicExamPrepPlan({
      examId,
      startDateStr: startDate,
      availableMinutesPerDay,
      subjects,
      syllabusTopics,
      exams,
      syllabusProgress,
      recentStudySessions: studySessions,
      preferredTime,
    })
  } else {
    // DAILY
    planBlueprint = generateDeterministicDailyPlan({
      dateStr: startDate,
      availableMinutes: availableMinutesPerDay,
      subjects,
      syllabusTopics,
      exams,
      syllabusProgress,
      recentStudySessions: studySessions,
      preferredTime,
    })
  }

  // 2. Enhance with AI (or fall back gracefully)
  const finalPlan = await enhancePlanWithAi(userId, planBlueprint)

  // 3. Persist to Database in DRAFT status
  const created = await prisma.studyPlan.create({
    data: {
      userId,
      title: finalPlan.title,
      description: finalPlan.description,
      status: 'DRAFT',
      mode: finalPlan.mode,
      startDate: finalPlan.startDate,
      endDate: finalPlan.endDate,
      totalMinutes: finalPlan.totalMinutes,
      targetExamId: finalPlan.targetExamId || null,
      items: {
        create: finalPlan.items.map((item) => ({
          userId,
          subjectId: item.subjectId,
          topicId: item.topicId || null,
          scheduledDate: item.scheduledDate,
          startTime: item.startTime,
          endTime: item.endTime,
          durationMinutes: item.durationMinutes,
          sessionType: item.sessionType,
          priority: item.priority,
          reason: item.reason,
          status: 'PENDING',
          notes: item.notes || null,
        })),
      },
    },
    include: {
      items: {
        include: {
          subject: { select: { id: true, name: true, color: true } },
          topic: { select: { id: true, title: true, unit: true, completed: true } },
        },
        orderBy: [{ scheduledDate: 'asc' }, { startTime: 'asc' }],
      },
    },
  })

  return created
}

/**
 * Lists study plans for the authenticated user
 */
export async function listStudyPlans(userId, query = {}) {
  const prisma = getPrisma()
  const page = Math.max(1, parseInt(query.page, 10) || 1)
  const limit = Math.max(1, Math.min(50, parseInt(query.limit, 10) || 20))
  const skip = (page - 1) * limit

  const where = { userId }
  if (query.status) where.status = query.status
  if (query.mode) where.mode = query.mode

  const [items, total] = await Promise.all([
    prisma.studyPlan.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      skip,
      take: limit,
      include: {
        items: {
          include: {
            subject: { select: { id: true, name: true, color: true } },
            topic: { select: { id: true, title: true, unit: true } },
          },
          orderBy: [{ scheduledDate: 'asc' }, { startTime: 'asc' }],
        },
      },
    }),
    prisma.studyPlan.count({ where }),
  ])

  return { items, total, page, limit }
}

/**
 * Retrieves a single study plan by ID
 */
export async function getStudyPlan(userId, id) {
  const prisma = getPrisma()
  const plan = await prisma.studyPlan.findFirst({
    where: { id, userId },
    include: {
      items: {
        include: {
          subject: { select: { id: true, name: true, color: true } },
          topic: { select: { id: true, title: true, unit: true, completed: true } },
        },
        orderBy: [{ scheduledDate: 'asc' }, { startTime: 'asc' }],
      },
    },
  })

  if (!plan) throw notFound('StudyPlan')
  return plan
}

/**
 * Updates a study plan's status or details
 */
export async function updateStudyPlan(userId, id, input) {
  const prisma = getPrisma()
  const exists = await prisma.studyPlan.findFirst({ where: { id, userId } })
  if (!exists) throw notFound('StudyPlan')

  return prisma.studyPlan.update({
    where: { id },
    data: input,
    include: {
      items: {
        include: {
          subject: { select: { id: true, name: true, color: true } },
          topic: { select: { id: true, title: true, unit: true } },
        },
        orderBy: [{ scheduledDate: 'asc' }, { startTime: 'asc' }],
      },
    },
  })
}

/**
 * Updates an individual study plan item (e.g. status, duration, notes)
 */
export async function updateStudyPlanItem(userId, itemId, input) {
  const prisma = getPrisma()
  const item = await prisma.studyPlanItem.findFirst({
    where: { id: itemId, userId },
    include: { studyPlan: true },
  })

  if (!item) throw notFound('StudyPlanItem')

  const updated = await prisma.studyPlanItem.update({
    where: { id: itemId },
    data: input,
    include: {
      subject: { select: { id: true, name: true, color: true } },
      topic: { select: { id: true, title: true, unit: true } },
    },
  })

  // If all items in this plan are completed or skipped, mark plan as COMPLETED
  const remaining = await prisma.studyPlanItem.count({
    where: {
      studyPlanId: item.studyPlanId,
      status: { in: ['PENDING', 'IN_PROGRESS'] },
    },
  })

  if (remaining === 0 && item.studyPlan.status === 'ACTIVE') {
    await prisma.studyPlan.update({
      where: { id: item.studyPlanId },
      data: { status: 'COMPLETED' },
    })
  }

  return updated
}

/**
 * Approves a draft study plan, setting it to ACTIVE and optionally creating corresponding Tasks
 */
export async function approveStudyPlan(userId, id, { createTasks = false } = {}) {
  const prisma = getPrisma()
  const plan = await prisma.studyPlan.findFirst({
    where: { id, userId },
    include: {
      items: {
        include: {
          subject: true,
          topic: true,
        },
      },
    },
  })

  if (!plan) throw notFound('StudyPlan')

  const updated = await prisma.studyPlan.update({
    where: { id },
    data: { status: 'ACTIVE' },
    include: {
      items: {
        include: {
          subject: { select: { id: true, name: true, color: true } },
          topic: { select: { id: true, title: true, unit: true } },
        },
        orderBy: [{ scheduledDate: 'asc' }, { startTime: 'asc' }],
      },
    },
  })

  // Create tasks if requested
  if (createTasks && plan.items.length > 0) {
    const tasksToCreate = plan.items
      .filter((item) => item.status === 'PENDING')
      .map((item) => ({
        userId,
        title: `Study ${item.subject.name}: ${item.topic?.title || item.sessionType}`,
        description: `${item.sessionType} session (${item.durationMinutes}m) scheduled for ${item.startTime}-${item.endTime}. Reason: ${item.reason || 'Study Planner'}`,
        category: 'Academic',
        priority: item.priority,
        dueDate: item.scheduledDate,
        completed: false,
      }))

    if (tasksToCreate.length > 0) {
      await prisma.task.createMany({
        data: tasksToCreate,
      })
    }
  }

  return updated
}

/**
 * Regenerates an existing study plan: preserves completed sessions and recalculates remaining work
 */
export async function regenerateStudyPlan(userId, id, options = {}) {
  const prisma = getPrisma()
  const existingPlan = await prisma.studyPlan.findFirst({
    where: { id, userId },
    include: {
      items: true,
    },
  })

  if (!existingPlan) throw notFound('StudyPlan')

  // Remove pending items while preserving completed/in_progress sessions
  await prisma.studyPlanItem.deleteMany({
    where: {
      studyPlanId: id,
      status: { in: ['PENDING', 'SKIPPED'] },
    },
  })

  // Re-run generation with same or updated options
  const newPlan = await generateStudyPlan(userId, {
    mode: existingPlan.mode,
    startDate: options.startDate || new Date().toISOString().slice(0, 10),
    availableMinutesPerDay: options.availableMinutesPerDay || 180,
    examId: existingPlan.targetExamId,
    preferredTime: options.preferredTime || 'Evening',
  })

  // Move items from newPlan into existingPlan and delete transient newPlan
  const newItems = await prisma.studyPlanItem.findMany({
    where: { studyPlanId: newPlan.id },
  })

  await prisma.studyPlanItem.updateMany({
    where: { studyPlanId: newPlan.id },
    data: { studyPlanId: id },
  })

  await prisma.studyPlan.delete({ where: { id: newPlan.id } })

  return getStudyPlan(userId, id)
}

/**
 * Deletes a study plan
 */
export async function deleteStudyPlan(userId, id) {
  const prisma = getPrisma()
  const exists = await prisma.studyPlan.findFirst({ where: { id, userId } })
  if (!exists) throw notFound('StudyPlan')

  return prisma.studyPlan.delete({ where: { id } })
}
