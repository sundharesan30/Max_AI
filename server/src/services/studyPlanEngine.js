import { rankCandidateTopics } from './studyPriorityService.js'
import { allocateTimeSlots, SESSION_DURATION_DEFAULTS } from './studyAvailabilityService.js'

/**
 * Builds a deterministic Daily Study Plan
 */
export function generateDeterministicDailyPlan({
  dateStr,
  availableMinutes = 180,
  subjects,
  syllabusTopics,
  exams,
  syllabusProgress,
  recentStudySessions,
  preferredTime = 'Evening',
}) {
  const rankedTopics = rankCandidateTopics({
    subjects,
    syllabusTopics,
    exams,
    syllabusProgress,
    recentStudySessions,
    currentDateStr: dateStr,
  })

  // Select candidate session types and durations
  const sessionRequests = []
  let plannedMinutes = 0

  for (const candidate of rankedTopics) {
    if (plannedMinutes >= availableMinutes) break

    if (!candidate.completed) {
      // Uncompleted topic: Needs LEARNING (45 min)
      const duration = Math.min(60, availableMinutes - plannedMinutes >= 45 ? 45 : availableMinutes - plannedMinutes)
      sessionRequests.push({
        candidate,
        type: 'LEARNING',
        duration,
      })
      plannedMinutes += duration

      // If exam is near (<= 3 days) or topic has high gap and we have plenty of time left, add PRACTICE
      if (availableMinutes - plannedMinutes >= 35 && (candidate.scores.urgency >= 70 || candidate.scores.syllabusGap >= 80)) {
        sessionRequests.push({
          candidate,
          type: 'PRACTICE',
          duration: 35,
        })
        plannedMinutes += 35
      }
    } else {
      // Completed topic: REVISION or PRACTICE
      const sessionType = candidate.scores.urgency >= 70 ? 'PRACTICE' : 'REVISION'
      const duration = Math.min(35, Math.max(20, availableMinutes - plannedMinutes))
      sessionRequests.push({
        candidate,
        type: sessionType,
        duration,
      })
      plannedMinutes += duration
    }
  }

  // Fallback if no subjects/topics exist
  if (sessionRequests.length === 0 && subjects.length > 0) {
    sessionRequests.push({
      candidate: {
        topicId: null,
        topicTitle: `${subjects[0].name} Study Session`,
        subjectId: subjects[0].id,
        subjectName: subjects[0].name,
        priority: 'MEDIUM',
        reason: 'General study session to build subject consistency',
      },
      type: 'LEARNING',
      duration: Math.min(60, availableMinutes),
    })
  }

  // Allocate non-overlapping time slots
  const allocated = allocateTimeSlots({
    dateStr,
    availableMinutes,
    durationsWithTypes: sessionRequests.map((s) => ({ type: s.type, duration: s.duration })),
    preferredTime,
  })

  const items = []
  for (let i = 0; i < allocated.slots.length; i += 1) {
    const slot = allocated.slots[i]
    const req = sessionRequests[i]
    if (!req) break

    items.push({
      scheduledDate: new Date(dateStr),
      startTime: slot.startTime,
      endTime: slot.endTime,
      durationMinutes: slot.durationMinutes,
      sessionType: slot.sessionType,
      priority: req.candidate.priority || 'MEDIUM',
      reason: req.candidate.reason || `Scheduled ${slot.sessionType.toLowerCase()} session`,
      status: 'PENDING',
      notes: null,
      subjectId: req.candidate.subjectId,
      topicId: req.candidate.topicId || null,
      topicTitle: req.candidate.topicTitle,
      subjectName: req.candidate.subjectName,
      subjectColor: req.candidate.subjectColor || '#F43F5E',
    })
  }

  return {
    title: `Daily Study Plan — ${dateStr}`,
    description: `Targeted ${allocated.totalAllocatedMinutes}m study plan prioritizing upcoming exams and high-impact syllabus topics.`,
    mode: 'DAILY',
    startDate: new Date(dateStr),
    endDate: new Date(dateStr),
    totalMinutes: allocated.totalAllocatedMinutes,
    items,
  }
}

/**
 * Builds a deterministic Weekly Study Plan
 */
export function generateDeterministicWeeklyPlan({
  startDateStr,
  availableMinutesPerDay = 180,
  subjects,
  syllabusTopics,
  exams,
  syllabusProgress,
  recentStudySessions,
  preferredTime = 'Evening',
}) {
  const startDate = new Date(startDateStr)
  const allItems = []
  let grandTotalMinutes = 0

  const rankedTopics = rankCandidateTopics({
    subjects,
    syllabusTopics,
    exams,
    syllabusProgress,
    recentStudySessions,
    currentDateStr: startDateStr,
  })

  // 7 days loop
  for (let dayOffset = 0; dayOffset < 7; dayOffset += 1) {
    const dayDate = new Date(startDate)
    dayDate.setDate(dayDate.getDate() + dayOffset)
    const dayDateStr = dayDate.toISOString().slice(0, 10)

    // Select 2-3 topics for this day
    const startIndex = (dayOffset * 2) % Math.max(1, rankedTopics.length)
    const dayCandidates = []
    for (let j = 0; j < 3; j += 1) {
      const c = rankedTopics[(startIndex + j) % rankedTopics.length]
      if (c && !dayCandidates.includes(c)) dayCandidates.push(c)
    }

    const sessionRequests = []
    let dayPlannedMins = 0

    for (let k = 0; k < dayCandidates.length; k += 1) {
      if (dayPlannedMins >= availableMinutesPerDay) break
      const candidate = dayCandidates[k]
      const isRevisionDay = dayOffset === 6 // 7th day is dedicated to revision / practice
      const sessionType = isRevisionDay ? 'REVISION' : (!candidate.completed ? 'LEARNING' : 'PRACTICE')
      const duration = Math.min(45, availableMinutesPerDay - dayPlannedMins)
      if (duration < 20) break

      sessionRequests.push({
        candidate,
        type: sessionType,
        duration,
      })
      dayPlannedMins += duration
    }

    const allocated = allocateTimeSlots({
      dateStr: dayDateStr,
      availableMinutes: availableMinutesPerDay,
      durationsWithTypes: sessionRequests.map((s) => ({ type: s.type, duration: s.duration })),
      preferredTime,
    })

    grandTotalMinutes += allocated.totalAllocatedMinutes

    for (let i = 0; i < allocated.slots.length; i += 1) {
      const slot = allocated.slots[i]
      const req = sessionRequests[i]
      if (!req) break

      allItems.push({
        scheduledDate: new Date(dayDateStr),
        startTime: slot.startTime,
        endTime: slot.endTime,
        durationMinutes: slot.durationMinutes,
        sessionType: slot.sessionType,
        priority: req.candidate.priority || 'MEDIUM',
        reason: req.candidate.reason || `Scheduled ${slot.sessionType.toLowerCase()} session`,
        status: 'PENDING',
        notes: null,
        subjectId: req.candidate.subjectId,
        topicId: req.candidate.topicId || null,
        topicTitle: req.candidate.topicTitle,
        subjectName: req.candidate.subjectName,
        subjectColor: req.candidate.subjectColor || '#F43F5E',
      })
    }
  }

  const endDate = new Date(startDate)
  endDate.setDate(endDate.getDate() + 6)

  return {
    title: `Weekly Study Plan (${startDateStr} to ${endDate.toISOString().slice(0, 10)})`,
    description: `Comprehensive 7-day schedule with ${allItems.length} sessions totaling ${Math.round(grandTotalMinutes / 60)}h ${grandTotalMinutes % 60}m.`,
    mode: 'WEEKLY',
    startDate,
    endDate,
    totalMinutes: grandTotalMinutes,
    items: allItems,
  }
}

/**
 * Builds an Exam Preparation Plan
 */
export function generateDeterministicExamPrepPlan({
  examId,
  startDateStr,
  availableMinutesPerDay = 180,
  subjects,
  syllabusTopics,
  exams,
  syllabusProgress,
  recentStudySessions,
  preferredTime = 'Evening',
}) {
  const targetExam = exams.find((e) => e.id === examId)
  if (!targetExam) {
    throw new Error('Target exam not found')
  }

  const targetSubject = subjects.find((s) => s.id === targetExam.subjectId)
  const examDateStr = new Date(targetExam.examDate).toISOString().slice(0, 10)

  // Rank topics specifically for this exam
  const rankedTopics = rankCandidateTopics({
    subjects,
    syllabusTopics,
    exams,
    syllabusProgress,
    recentStudySessions,
    currentDateStr: startDateStr,
    targetExamId: examId,
  })

  // Calculate days remaining up to exam date (capped at 14 days)
  const startDate = new Date(startDateStr)
  const examDate = new Date(targetExam.examDate)
  const rawDays = Math.round((examDate.getTime() - startDate.getTime()) / (1000 * 60 * 60 * 24))
  const planDays = Math.max(1, Math.min(14, rawDays > 0 ? rawDays : 1))

  const allItems = []
  let grandTotalMinutes = 0

  for (let dayOffset = 0; dayOffset < planDays; dayOffset += 1) {
    const dayDate = new Date(startDate)
    dayDate.setDate(dayDate.getDate() + dayOffset)
    const dayDateStr = dayDate.toISOString().slice(0, 10)

    const isFinalDay = dayOffset === planDays - 1
    const isPenultimateDay = dayOffset === planDays - 2

    const sessionRequests = []
    let dayPlannedMins = 0

    if (isFinalDay) {
      // Exam eve: light review + formulas/summary
      sessionRequests.push({
        candidate: rankedTopics[0] || {
          topicId: null,
          topicTitle: `${targetSubject?.name || 'Subject'} Final Summary & Formula Review`,
          subjectId: targetExam.subjectId,
          subjectName: targetSubject?.name || 'Exam Prep',
          priority: 'HIGH',
          reason: 'Final pre-exam concept reinforcement',
        },
        type: 'REVIEW',
        duration: Math.min(60, availableMinutesPerDay),
      })
    } else if (isPenultimateDay) {
      // 2 days before: Mock Test + Review
      sessionRequests.push({
        candidate: {
          topicId: null,
          topicTitle: `${targetSubject?.name || 'Subject'} Timed Mock Exam`,
          subjectId: targetExam.subjectId,
          subjectName: targetSubject?.name || 'Exam Prep',
          priority: 'HIGH',
          reason: 'Full exam simulation to test speed and accuracy',
        },
        type: 'MOCK_TEST',
        duration: Math.min(90, availableMinutesPerDay),
      })
      if (availableMinutesPerDay >= 120) {
        sessionRequests.push({
          candidate: {
            topicId: null,
            topicTitle: 'Mock Exam Error Analysis',
            subjectId: targetExam.subjectId,
            subjectName: targetSubject?.name || 'Exam Prep',
            priority: 'HIGH',
            reason: 'Identify and correct mistakes from mock exam',
          },
          type: 'REVIEW',
          duration: 30,
        })
      }
    } else {
      // Regular prep day: Focus on weakest/uncompleted units
      const topicIndex = (dayOffset * 2) % Math.max(1, rankedTopics.length)
      for (let j = 0; j < 2; j += 1) {
        if (dayPlannedMins >= availableMinutesPerDay) break
        const candidate = rankedTopics[(topicIndex + j) % rankedTopics.length]
        if (!candidate) continue

        const duration = Math.min(45, availableMinutesPerDay - dayPlannedMins)
        if (duration < 25) break

        const sessionType = candidate.completed ? 'PRACTICE' : 'LEARNING'
        sessionRequests.push({
          candidate,
          type: sessionType,
          duration,
        })
        dayPlannedMins += duration
      }
    }

    const allocated = allocateTimeSlots({
      dateStr: dayDateStr,
      availableMinutes: availableMinutesPerDay,
      durationsWithTypes: sessionRequests.map((s) => ({ type: s.type, duration: s.duration })),
      preferredTime,
    })

    grandTotalMinutes += allocated.totalAllocatedMinutes

    for (let i = 0; i < allocated.slots.length; i += 1) {
      const slot = allocated.slots[i]
      const req = sessionRequests[i]
      if (!req) break

      allItems.push({
        scheduledDate: new Date(dayDateStr),
        startTime: slot.startTime,
        endTime: slot.endTime,
        durationMinutes: slot.durationMinutes,
        sessionType: slot.sessionType,
        priority: req.candidate.priority || 'HIGH',
        reason: req.candidate.reason || `Exam preparation ${slot.sessionType.toLowerCase()} session`,
        status: 'PENDING',
        notes: null,
        subjectId: req.candidate.subjectId,
        topicId: req.candidate.topicId || null,
        topicTitle: req.candidate.topicTitle,
        subjectName: req.candidate.subjectName,
        subjectColor: req.candidate.subjectColor || '#F43F5E',
      })
    }
  }

  const endDate = new Date(startDate)
  endDate.setDate(endDate.getDate() + (planDays - 1))

  return {
    title: `Exam Prep: ${targetExam.title} (${targetSubject?.name || 'Subject'})`,
    description: `Targeted ${planDays}-day countdown plan covering syllabus gaps, practice problems, and timed mock tests.`,
    mode: 'EXAM_PREP',
    targetExamId: examId,
    startDate,
    endDate,
    totalMinutes: grandTotalMinutes,
    items: allItems,
  }
}
