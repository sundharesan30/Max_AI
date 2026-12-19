import { daysBetweenDates } from './analyticsEngine.js'

/**
 * Calculates exam urgency score (0-100) and urgency label
 */
export function calculateExamUrgency(exam, currentDateStr) {
  if (!exam || !exam.examDate) {
    return { score: 0, label: 'NONE', daysRemaining: null }
  }

  const daysRemaining = daysBetweenDates(currentDateStr, exam.examDate)
  if (daysRemaining < 0) {
    return { score: 0, label: 'COMPLETED', daysRemaining }
  }
  if (daysRemaining <= 1) {
    return { score: 100, label: 'CRITICAL', daysRemaining }
  }
  if (daysRemaining <= 3) {
    return { score: 85, label: 'VERY_HIGH', daysRemaining }
  }
  if (daysRemaining <= 7) {
    return { score: 70, label: 'HIGH', daysRemaining }
  }
  if (daysRemaining <= 14) {
    return { score: 50, label: 'MEDIUM', daysRemaining }
  }
  return { score: 25, label: 'NORMAL', daysRemaining }
}

/**
 * Calculates syllabus gap score (0-100)
 */
export function calculateSyllabusGap(topic, subjectProgress) {
  const subjectCompletion = subjectProgress?.completionRate ?? 0
  const subjectGap = Math.max(0, 100 - subjectCompletion)

  if (!topic) {
    return Math.round(subjectGap)
  }

  if (!topic.completed) {
    // Uncompleted topic heavily weighted by subject deficit
    return Math.min(100, Math.round(70 + (subjectGap * 0.3)))
  }

  // Already completed topic has a low gap, only needed for maintenance/revision
  return Math.min(40, Math.max(10, Math.round(subjectGap * 0.2)))
}

/**
 * Calculates academic importance score (0-100)
 */
export function calculateAcademicImportance(subject, topic) {
  let subjectWeight = 60
  if (subject?.priority === 'HIGH') subjectWeight = 100
  else if (subject?.priority === 'LOW') subjectWeight = 30

  const topicWeight = Math.min(100, Math.max(20, (topic?.weightage || 1) * 20))
  return Math.round((subjectWeight * 0.5) + (topicWeight * 0.5))
}

/**
 * Calculates subject weakness / risk score (0-100)
 */
export function calculateWeaknessScore(subjectProgress) {
  const risk = subjectProgress?.risk || 'Low'
  if (risk === 'High') return 90
  if (risk === 'Medium') return 60
  return 20
}

/**
 * Calculates study deficit score (0-100) based on recent study time
 */
export function calculateStudyDeficit(subjectId, recentStudySessions) {
  const subjectMinutes = (recentStudySessions || [])
    .filter((s) => s.subjectId === subjectId)
    .reduce((sum, s) => sum + (s.duration || 0), 0)

  if (subjectMinutes === 0) return 100
  if (subjectMinutes < 60) return 75
  if (subjectMinutes < 120) return 50
  if (subjectMinutes < 240) return 30
  return 15
}

/**
 * Calculates recency need score (0-100) based on days since last studied
 */
export function calculateRecencyNeed(topicId, subjectId, studySessions, currentDateStr) {
  const matching = (studySessions || []).filter(
    (s) => (topicId && s.topicId === topicId) || s.subjectId === subjectId,
  )

  if (matching.length === 0) return 100

  // Find most recent session
  const sorted = [...matching].sort((a, b) => new Date(b.startedAt) - new Date(a.startedAt))
  const lastDate = sorted[0]?.startedAt
  if (!lastDate) return 100

  const daysSince = Math.max(0, daysBetweenDates(lastDate, currentDateStr))
  if (daysSince >= 14) return 90
  if (daysSince >= 7) return 70
  if (daysSince >= 3) return 40
  return 15
}

/**
 * Human-readable priority label based on 0-100 score
 */
export function scoreToPriorityLabel(score) {
  if (score >= 80) return 'HIGH'
  if (score >= 50) return 'MEDIUM'
  return 'LOW'
}

/**
 * Generates an explainable deterministic reason for topic prioritization
 */
export function generatePriorityReason({
  topicName,
  subjectName,
  exam,
  urgency,
  gapScore,
  priorityScore,
  topicCompleted,
}) {
  const parts = []

  if (urgency.daysRemaining !== null && urgency.daysRemaining >= 0) {
    if (urgency.daysRemaining <= 1) {
      parts.push(`${subjectName} exam is TOMORROW (${urgency.daysRemaining}d remaining)`)
    } else {
      parts.push(`${subjectName} exam in ${urgency.daysRemaining} days`)
    }
  }

  if (!topicCompleted) {
    if (gapScore >= 75) parts.push('Low syllabus completion')
    else parts.push('Core topic pending completion')
  } else {
    parts.push('Scheduled for reinforcement and active revision')
  }

  if (parts.length === 0) {
    parts.push(`Curated for balanced ${subjectName} preparation`)
  }

  return parts.join(' · ')
}

/**
 * Calculates composite priority for all candidate topics
 */
export function rankCandidateTopics({
  subjects,
  syllabusTopics,
  exams,
  syllabusProgress,
  recentStudySessions,
  currentDateStr,
  targetExamId = null,
  topicLearningProfiles = [],
}) {
  const candidates = []
  const profilesMap = new Map((topicLearningProfiles || []).map((p) => [p.topicId, p]))

  // If targetExamId is provided, filter or boost that exam
  const activeExams = exams.filter((e) => {
    const days = daysBetweenDates(currentDateStr, e.examDate)
    return days >= 0
  })

  subjects.forEach((subject) => {
    const subjectTopics = syllabusTopics.filter((t) => t.subjectId === subject.id)
    const subjectProg = syllabusProgress.find((p) => p.subjectId === subject.id)
    
    // Find nearest upcoming exam for this subject
    const subjectExams = activeExams
      .filter((e) => e.subjectId === subject.id)
      .sort((a, b) => new Date(a.examDate) - new Date(b.examDate))
    const nearestExam = subjectExams[0] || null

    // If targetExamId is specified, only include its subject
    if (targetExamId) {
      const isTargetSubject = exams.some((e) => e.id === targetExamId && e.subjectId === subject.id)
      if (!isTargetSubject) return
    }

    const urgency = calculateExamUrgency(nearestExam, currentDateStr)
    const weakness = calculateWeaknessScore(subjectProg)
    const studyDeficit = calculateStudyDeficit(subject.id, recentStudySessions)

    // If subject has topics, score each topic
    if (subjectTopics.length > 0) {
      subjectTopics.forEach((topic) => {
        const gapScore = calculateSyllabusGap(topic, subjectProg)
        const academicImportance = calculateAcademicImportance(subject, topic)
        const recencyNeed = calculateRecencyNeed(topic.id, subject.id, recentStudySessions, currentDateStr)

        const profile = profilesMap.get(topic.id)
        let adaptiveBoost = 0
        const adaptiveNotes = []

        if (profile) {
          if (profile.state === 'STRUGGLING') {
            adaptiveBoost += 15
            adaptiveNotes.push('Struggling topic (+15)')
          } else if (profile.state === 'LEARNING' && profile.difficultyScore >= 65) {
            adaptiveBoost += 8
            adaptiveNotes.push('Challenging topic (+8)')
          }

          if (profile.retentionRisk === 'HIGH') {
            adaptiveBoost += 12
            adaptiveNotes.push('High retention risk (+12)')
          } else if (profile.retentionRisk === 'MEDIUM') {
            adaptiveBoost += 5
          }

          if (profile.state === 'MASTERED' && profile.retentionRisk === 'LOW') {
            adaptiveBoost -= 15
            adaptiveNotes.push('Mastered topic (-15)')
          }
        }

        const rawScore =
          (urgency.score * 0.30) +
          (gapScore * 0.25) +
          (academicImportance * 0.15) +
          (weakness * 0.15) +
          (studyDeficit * 0.10) +
          (recencyNeed * 0.05) +
          adaptiveBoost

        const priorityScore = Math.min(100, Math.max(0, Math.round(rawScore)))
        const priorityLabel = scoreToPriorityLabel(priorityScore)

        let baseReason = generatePriorityReason({
          topicName: topic.title,
          subjectName: subject.name,
          exam: nearestExam,
          urgency,
          gapScore,
          priorityScore,
          topicCompleted: topic.completed,
        })
        if (adaptiveNotes.length > 0) {
          baseReason += ` · Adaptive: ${adaptiveNotes.join(', ')}`
        }

        candidates.push({
          topicId: topic.id,
          topicTitle: topic.title,
          unit: topic.unit,
          completed: topic.completed,
          subjectId: subject.id,
          subjectName: subject.name,
          subjectColor: subject.color || '#F43F5E',
          exam: nearestExam,
          scores: {
            urgency: urgency.score,
            syllabusGap: gapScore,
            academicImportance,
            weakness,
            studyDeficit,
            recencyNeed,
            adaptiveBoost,
            composite: priorityScore,
          },
          learningProfile: profile ? {
            masteryScore: profile.masteryScore,
            confidenceScore: profile.confidenceScore,
            difficultyScore: profile.difficultyScore,
            state: profile.state,
            retentionRisk: profile.retentionRisk,
            momentum: profile.momentum,
          } : null,
          priorityScore,
          priority: priorityLabel,
          reason: baseReason,
        })
      })
    } else {
      // Subject with no syllabus topics yet: create a general subject study candidate
      const gapScore = calculateSyllabusGap(null, subjectProg)
      const academicImportance = calculateAcademicImportance(subject, null)
      const recencyNeed = calculateRecencyNeed(null, subject.id, recentStudySessions, currentDateStr)

      const rawScore =
        (urgency.score * 0.30) +
        (gapScore * 0.25) +
        (academicImportance * 0.15) +
        (weakness * 0.15) +
        (studyDeficit * 0.10) +
        (recencyNeed * 0.05)

      const priorityScore = Math.min(100, Math.max(0, Math.round(rawScore)))
      const priorityLabel = scoreToPriorityLabel(priorityScore)

      candidates.push({
        topicId: null,
        topicTitle: `General ${subject.name} Study & Notes`,
        unit: 'Overview',
        completed: false,
        subjectId: subject.id,
        subjectName: subject.name,
        subjectColor: subject.color || '#F43F5E',
        exam: nearestExam,
        scores: {
          urgency: urgency.score,
          syllabusGap: gapScore,
          academicImportance,
          weakness,
          studyDeficit,
          recencyNeed,
          composite: priorityScore,
        },
        priorityScore,
        priority: priorityLabel,
        reason: generatePriorityReason({
          topicName: subject.name,
          subjectName: subject.name,
          exam: nearestExam,
          urgency,
          gapScore,
          priorityScore,
          topicCompleted: false,
        }),
      })
    }
  })

  // Sort descending by priorityScore
  return candidates.sort((a, b) => b.priorityScore - a.priorityScore)
}
