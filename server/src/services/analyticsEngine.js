import { Priority } from '@prisma/client'

/**
 * Calculates days between two date objects or ISO strings (date-only comparison)
 */
export function daysBetweenDates(d1, d2) {
  const date1 = new Date(d1)
  const date2 = new Date(d2)
  // Strip time parts
  date1.setHours(12, 0, 0, 0)
  date2.setHours(12, 0, 0, 0)
  const diffTime = date2.getTime() - date1.getTime()
  return Math.round(diffTime / (1000 * 60 * 60 * 24))
}

/**
 * Computes study analytics
 */
export function calculateStudyAnalytics(studySessions, subjects, dateKeys) {
  const totalMinutes = studySessions.reduce((sum, s) => sum + s.duration, 0)
  const numSessions = studySessions.length
  const avgSessionDuration = numSessions > 0 ? Math.round(totalMinutes / numSessions) : 0
  
  const shortSessions = studySessions.filter(s => s.duration < 30).length
  const longSessions = studySessions.filter(s => s.duration >= 60).length

  // Daily study minutes mapping
  const dailyStudyMinutes = {}
  dateKeys.forEach(k => { dailyStudyMinutes[k] = 0 })
  studySessions.forEach(s => {
    const key = new Date(s.startedAt).toISOString().slice(0, 10)
    if (key in dailyStudyMinutes) {
      dailyStudyMinutes[key] += s.duration
    }
  })

  const activeStudyDays = Object.values(dailyStudyMinutes).filter(min => min > 0).length
  const studyConsistency = dateKeys.length > 0 ? Math.round((activeStudyDays / dateKeys.length) * 100) : 0

  // Longest study day
  let longestDayDate = null
  let longestDayMinutes = 0
  Object.entries(dailyStudyMinutes).forEach(([date, mins]) => {
    if (mins > longestDayMinutes) {
      longestDayMinutes = mins
      longestDayDate = date
    }
  })

  // Subject distribution
  const subjectMinutes = {}
  subjects.forEach(sub => { subjectMinutes[sub.id] = 0 })
  studySessions.forEach(s => {
    if (s.subjectId in subjectMinutes) {
      subjectMinutes[s.subjectId] += s.duration
    }
  })

  const subjectDistribution = subjects.map(sub => {
    const minutes = subjectMinutes[sub.id] || 0
    return {
      subjectId: sub.id,
      subjectName: sub.name,
      color: sub.color || '#F43F5E',
      minutes,
      percentage: totalMinutes > 0 ? Math.round((minutes / totalMinutes) * 100) : 0
    }
  }).sort((a, b) => b.minutes - a.minutes)

  // Peak study hours & weekday productivity
  const weekdayMinutes = Array(7).fill(0)
  const hourlyMinutes = Array(24).fill(0)

  studySessions.forEach(s => {
    const d = new Date(s.startedAt)
    // Weekday
    const day = d.getDay() // 0 = Sun, 1 = Mon ...
    weekdayMinutes[day] += s.duration

    // Hourly
    const hour = d.getHours()
    hourlyMinutes[hour] += s.duration
  })

  const daysOfWeek = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']
  let maxWeekdayMins = 0
  let mostProductiveDay = 'No sessions logged'
  weekdayMinutes.forEach((mins, dayIdx) => {
    if (mins > maxWeekdayMins) {
      maxWeekdayMins = mins
      mostProductiveDay = daysOfWeek[dayIdx]
    }
  })

  // Find peak 3-hour window
  let peakHourStart = 18 // Default 6 PM
  let maxWindowMins = 0
  for (let i = 0; i < 22; i++) {
    const windowMins = hourlyMinutes[i] + hourlyMinutes[i + 1] + hourlyMinutes[i + 2]
    if (windowMins > maxWindowMins) {
      maxWindowMins = windowMins
      peakHourStart = i
    }
  }
  const peakTimeWindow = maxWindowMins > 0 
    ? `${String(peakHourStart).padStart(2, '0')}:00 - ${String(peakHourStart + 3).padStart(2, '0')}:00`
    : 'No sessions logged'

  return {
    totalMinutes,
    dailyAverageMinutes: dateKeys.length > 0 ? Math.round(totalMinutes / dateKeys.length) : 0,
    studyConsistency,
    longestDay: longestDayDate ? { date: longestDayDate, minutes: longestDayMinutes } : null,
    numSessions,
    avgSessionDuration,
    shortSessions,
    longSessions,
    subjectDistribution,
    mostProductiveDay,
    peakTimeWindow,
    weekdayMinutes,
    hourlyMinutes
  }
}

/**
 * Calculates syllabus completion for subjects
 */
export function calculateSyllabusProgress(subjects, syllabusTopics) {
  return subjects.map(sub => {
    const topics = syllabusTopics.filter(t => t.subjectId === sub.id)
    const total = topics.length
    const completed = topics.filter(t => t.completed).length
    const completionRate = total > 0 ? Math.round((completed / total) * 100) : 0
    
    // Risk estimation based on completion rate
    let risk = 'Low'
    if (completionRate < 30) risk = 'High'
    else if (completionRate < 60) risk = 'Medium'

    return {
      subjectId: sub.id,
      subjectName: sub.name,
      color: sub.color || '#F43F5E',
      totalTopics: total,
      completedTopics: completed,
      completionRate,
      risk
    }
  })
}

/**
 * Exam Analysis & Risk Classification
 */
export function analyzeExams(exams, subjects, syllabusTopics, studySessions, currentDateStr) {
  return exams.map(exam => {
    const subject = subjects.find(s => s.id === exam.subjectId)
    const daysRemaining = daysBetweenDates(currentDateStr, exam.examDate)
    
    // Syllabus progress for this subject
    const topics = syllabusTopics.filter(t => t.subjectId === exam.subjectId)
    const totalTopics = topics.length
    const completedTopics = topics.filter(t => t.completed).length
    const syllabusCompletion = totalTopics > 0 ? Math.round((completedTopics / totalTopics) * 100) : 0

    // Logged study time in hours
    const loggedMins = studySessions.filter(s => s.subjectId === exam.subjectId).reduce((sum, s) => sum + s.duration, 0)
    const loggedHours = Math.round((loggedMins / 60) * 10) / 10

    // Recommendation hours
    // A base requirement of 15 hours, scaling with weightage or remaining syllabus
    const recommendedHours = Math.max(5, Math.round(15 * (1 - syllabusCompletion / 100) * (subject?.priority === 'HIGH' ? 1.5 : 1)))

    // Preparation score (0-100)
    const prepPercentage = Math.round((syllabusCompletion * 0.7) + (Math.min(1, recommendedHours > 0 ? loggedHours / recommendedHours : 1) * 30))

    // Risk classification
    let riskLevel = 'Low Risk'
    if (daysRemaining < 0) {
      riskLevel = 'Completed'
    } else if (daysRemaining <= 3 && prepPercentage < 50) {
      riskLevel = 'Critical'
    } else if (daysRemaining <= 7 && prepPercentage < 30) {
      riskLevel = 'Critical'
    } else if (daysRemaining <= 7 && prepPercentage < 60) {
      riskLevel = 'High Risk'
    } else if (daysRemaining <= 14 && prepPercentage < 45) {
      riskLevel = 'High Risk'
    } else if (daysRemaining <= 14 && prepPercentage < 75) {
      riskLevel = 'Medium Risk'
    } else if (daysRemaining <= 30 && prepPercentage < 50) {
      riskLevel = 'Medium Risk'
    }

    // Recommendation
    let recommendation = 'Keep up the consistent work.'
    if (daysRemaining >= 0) {
      const incompleteWeightyTopics = topics
        .filter(t => !t.completed)
        .sort((a, b) => (b.weightage || 1) - (a.weightage || 1))
      
      if (incompleteWeightyTopics.length > 0) {
        recommendation = `Prioritize ${incompleteWeightyTopics.slice(0, 2).map(t => t.title).join(' and ')} in your next study sessions.`
      } else if (syllabusCompletion === 100) {
        recommendation = 'Syllabus complete. Focus on revision and mock test papers.'
      }
    }

    // Readiness Score explainable components
    const syllabusScore = syllabusCompletion
    const consistencyScore = Math.min(100, Math.round((loggedHours / (recommendedHours || 1)) * 100))
    const examReadinessScore = Math.round((syllabusScore * 0.6) + (consistencyScore * 0.4))

    return {
      examId: exam.id,
      title: exam.title,
      subjectName: subject?.name || 'Unknown Subject',
      subjectId: exam.subjectId,
      examDate: exam.examDate,
      daysRemaining,
      syllabusCompletion,
      loggedHours,
      recommendedHours,
      prepPercentage,
      riskLevel,
      recommendation,
      examReadinessScore,
      scoreDetails: {
        syllabus: syllabusScore,
        activity: consistencyScore,
        daysRemaining
      }
    }
  }).sort((a, b) => a.daysRemaining - b.daysRemaining)
}

/**
 * Habit streaking and completion analysis
 */
export function calculateHabitAnalytics(habits, completions, dateKeys, todayStr) {
  if (habits.length === 0) {
    return {
      completionRate: 0,
      longestStreak: 0,
      activeStreaks: 0,
      weekendRate: 0,
      weekdayRate: 0,
      details: []
    }
  }

  let totalScheduled = 0
  let totalCompletions = 0
  let weekendScheduled = 0
  let weekendCompletions = 0
  let weekdayScheduled = 0
  let weekdayCompletions = 0

  const habitDetails = habits.map(habit => {
    // completions for this habit
    const habComps = completions.filter(c => c.habitId === habit.id).map(c => c.date.toISOString().slice(0, 10))
    
    // calculate scheduled days in period
    let scheduledDays = 0
    let completedDays = 0

    dateKeys.forEach(key => {
      const d = new Date(`${key}T12:00:00Z`)
      const dayOfWeek = d.getUTCDay()
      const isWeekend = dayOfWeek === 0 || dayOfWeek === 6

      let isScheduled = false
      if (habit.frequency === 'DAILY') {
        isScheduled = true
      } else if (habit.frequency === 'SELECTED_DAYS' && habit.selectedDays.includes(dayOfWeek)) {
        isScheduled = true
      }

      if (isScheduled) {
        scheduledDays++
        totalScheduled++
        if (isWeekend) weekendScheduled++
        else weekdayScheduled++

        if (habComps.includes(key)) {
          completedDays++
          totalCompletions++
          if (isWeekend) weekendCompletions++
          else weekdayCompletions++
        }
      }
    })

    // streak calculations
    let currentStreak = 0
    let bestStreak = 0
    let tempStreak = 0

    // Scan backwards from today to find current streak
    let scanDate = new Date(`${todayStr}T12:00:00Z`)
    let continues = true
    while (continues) {
      const key = scanDate.toISOString().slice(0, 10)
      const dayOfWeek = scanDate.getUTCDay()
      
      let isScheduled = false
      if (habit.frequency === 'DAILY') isScheduled = true
      else if (habit.frequency === 'SELECTED_DAYS' && habit.selectedDays.includes(dayOfWeek)) isScheduled = true

      if (isScheduled) {
        if (habComps.includes(key)) {
          currentStreak++
        } else {
          // If it was scheduled but not completed, streak is broken
          continues = false
        }
      }
      
      // Move back 1 day
      scanDate.setUTCDate(scanDate.getUTCDate() - 1)
      if (daysBetweenDates(scanDate.toISOString().slice(0, 10), dateKeys[0]) > 0) {
        // Stop scanning if we go too far back past history
        break
      }
    }

    // Best streak logic in completions history
    const sortedComps = [...habComps].sort()
    let prev = null
    sortedComps.forEach(c => {
      if (prev === null) {
        tempStreak = 1
      } else {
        const diff = daysBetweenDates(prev, c)
        if (diff <= 1) { // consecutive or same day
          tempStreak++
        } else {
          if (tempStreak > bestStreak) bestStreak = tempStreak
          tempStreak = 1
        }
      }
      prev = c
    })
    if (tempStreak > bestStreak) bestStreak = tempStreak

    return {
      habitId: habit.id,
      name: habit.name,
      completionRate: scheduledDays > 0 ? Math.round((completedDays / scheduledDays) * 100) : 0,
      currentStreak,
      bestStreak: Math.max(bestStreak, currentStreak)
    }
  })

  const overallCompletionRate = totalScheduled > 0 ? Math.round((totalCompletions / totalScheduled) * 100) : 0
  const maxLongestStreak = Math.max(0, ...habitDetails.map(h => h.bestStreak))
  const activeStreaksCount = habitDetails.filter(h => h.currentStreak > 0).length

  return {
    completionRate: overallCompletionRate,
    longestStreak: maxLongestStreak,
    activeStreaks: activeStreaksCount,
    weekendRate: weekendScheduled > 0 ? Math.round((weekendCompletions / weekendScheduled) * 100) : 0,
    weekdayRate: weekdayScheduled > 0 ? Math.round((weekdayCompletions / weekdayScheduled) * 100) : 0,
    details: habitDetails
  }
}

/**
 * Goal performance analytics
 */
export function calculateGoalAnalytics(goals) {
  if (goals.length === 0) {
    return {
      completionRate: 0,
      completedCount: 0,
      totalCount: 0,
      missedCount: 0,
      academicRate: 0,
      personalRate: 0
    }
  }

  const completed = goals.filter(g => g.completed)
  const missed = goals.filter(g => !g.completed)
  const rate = Math.round((completed.length / goals.length) * 100)

  const academicGoals = goals.filter(g => g.category === 'Academic')
  const completedAcademic = academicGoals.filter(g => g.completed)
  const academicRate = academicGoals.length > 0 ? Math.round((completedAcademic.length / academicGoals.length) * 100) : 0

  const personalGoals = goals.filter(g => g.category === 'Personal')
  const completedPersonal = personalGoals.filter(g => g.completed)
  const personalRate = personalGoals.length > 0 ? Math.round((completedPersonal.length / personalGoals.length) * 100) : 0

  return {
    completionRate: rate,
    completedCount: completed.length,
    totalCount: goals.length,
    missedCount: missed.length,
    academicRate,
    personalRate
  }
}

/**
 * Main calculation: explainable overall Productivity Score (0-100)
 */
export function calculateProductivityScore(goalRate, taskRate, studyConsistency, habitRate, deadlinePerformance) {
  // Weights:
  // Goal completion rate: 25%
  // Task completion rate: 25%
  // Study consistency rate: 20%
  // Habit completion rate: 20%
  // Deadline adherence rate: 10%
  const score = Math.round(
    (goalRate * 0.25) +
    (taskRate * 0.25) +
    (studyConsistency * 0.20) +
    (habitRate * 0.20) +
    (deadlinePerformance * 0.10)
  )

  return {
    score,
    breakdown: {
      goals: goalRate,
      tasks: taskRate,
      study: studyConsistency,
      habits: habitRate,
      deadlines: deadlinePerformance
    }
  }
}

/**
 * Calculates deadline adherence performance based on completed & pending tasks
 */
export function calculateDeadlinePerformance(tasks, todayStr) {
  const tasksWithDueDate = tasks.filter(t => t.dueDate)
  if (tasksWithDueDate.length === 0) return 100 // default perfect score if no deadlines

  const completedOnTime = tasksWithDueDate.filter(t => {
    if (!t.completed) return false
    const dueStr = new Date(t.dueDate).toISOString().slice(0, 10)
    const compStr = new Date(t.completedAt).toISOString().slice(0, 10)
    return compStr <= dueStr
  }).length

  const overduePending = tasksWithDueDate.filter(t => {
    if (t.completed) return false
    const dueStr = new Date(t.dueDate).toISOString().slice(0, 10)
    return dueStr < todayStr
  }).length

  const totalEvaluated = tasksWithDueDate.length
  // Adherence score logic: penalize for missed deadlines & overdue tasks
  const successCount = Math.max(0, completedOnTime - overduePending)
  return Math.round((successCount / totalEvaluated) * 100)
}

/**
 * Risk Assessment & Attention Required
 */
export function detectRisks(examsAnalysis, goalAnalytics, habitAnalytics, studyAnalytics, tasks, todayStr) {
  const risks = []

  // 1. Exam Risks (Critical/High/Medium risk exams)
  examsAnalysis.forEach(ea => {
    if (ea.daysRemaining >= 0 && (ea.riskLevel === 'Critical' || ea.riskLevel === 'High Risk')) {
      risks.push({
        type: 'Exam Risk',
        title: `${ea.subjectName} Exam Approaching`,
        detail: `Exam on ${new Date(ea.examDate).toLocaleDateString()} (${ea.daysRemaining} days left). Syllabus completion is at ${ea.syllabusCompletion}% with ${ea.loggedHours}h studied of recommended ${ea.recommendedHours}h.`,
        severity: ea.riskLevel === 'Critical' ? 'Critical' : 'High',
        subjectId: ea.subjectId
      })
    }
  })

  // 2. Goal completion drops
  if (goalAnalytics.totalCount >= 5 && goalAnalytics.completionRate < 50) {
    risks.push({
      type: 'Goal Risk',
      title: 'Low Goal Completion Rate',
      detail: `Your goal completion rate is currently at ${goalAnalytics.completionRate}% (completed ${goalAnalytics.completedCount} out of ${goalAnalytics.totalCount} goals).`,
      severity: 'Medium'
    })
  }

  // 3. Overdue tasks list
  const overdueTasks = tasks.filter(t => !t.completed && t.dueDate && new Date(t.dueDate).toISOString().slice(0, 10) < todayStr)
  if (overdueTasks.length > 0) {
    risks.push({
      type: 'Deadline Risk',
      title: `${overdueTasks.length} Overdue Tasks`,
      detail: `You have ${overdueTasks.length} pending task(s) past their due dates. Highest priority is "${overdueTasks[0].title}".`,
      severity: overdueTasks.length > 3 ? 'High' : 'Medium'
    })
  }

  // 4. Study consistency checks
  if (studyAnalytics.numSessions >= 3 && studyAnalytics.studyConsistency < 40) {
    risks.push({
      type: 'Study Risk',
      title: 'Study Consistency Dropping',
      detail: `You have studied on only ${studyAnalytics.studyConsistency}% of days in this period. Maintain daily routines to prevent cramming.`,
      severity: 'Medium'
    })
  }

  // 5. Syllabus gaps
  const syllabusUndercompleted = examsAnalysis.filter(ea => ea.daysRemaining >= 0 && ea.syllabusCompletion < 40)
  syllabusUndercompleted.forEach(su => {
    // If not already covered in exam risks
    if (!risks.find(r => r.type === 'Exam Risk' && r.subjectId === su.subjectId)) {
      risks.push({
        type: 'Syllabus Risk',
        title: `${su.subjectName} Syllabus Lagging`,
        detail: `Syllabus for ${su.subjectName} is only ${su.syllabusCompletion}% complete.`,
        severity: 'Medium',
        subjectId: su.subjectId
      })
    }
  })

  return risks.sort((a, b) => {
    const sevMap = { 'Critical': 4, 'High': 3, 'Medium': 2, 'Low': 1 }
    return (sevMap[b.severity] || 0) - (sevMap[a.severity] || 0)
  })
}

/**
 * Generate actionable prioritized recommendations
 */
export function generateRecommendations(examsAnalysis, risks, goalAnalytics, studyAnalytics, tasks, todayStr) {
  const recommendations = []

  // Add exam recovery recommendations
  const criticalExams = examsAnalysis.filter(ea => ea.daysRemaining >= 0 && (ea.riskLevel === 'Critical' || ea.riskLevel === 'High Risk'))
  criticalExams.forEach(ce => {
    recommendations.push({
      priority: 'HIGH',
      action: `Dedicate your next study session to ${ce.subjectName}.`,
      rationale: ce.recommendation || `Your exam is in ${ce.daysRemaining} days with ${ce.syllabusCompletion}% syllabus coverage.`
    })
  })

  // Add weekday / weekend recommendation
  if (studyAnalytics.studyConsistency > 0) {
    const sunMins = studyAnalytics.weekdayMinutes?.[0] || 0
    const satMins = studyAnalytics.weekdayMinutes?.[6] || 0
    const weekendTotal = sunMins + satMins
    if (weekendTotal === 0) {
      recommendations.push({
        priority: 'MEDIUM',
        action: 'Schedule a light 45-minute study session on Saturday or Sunday.',
        rationale: 'Your weekend study activity is currently 0. Committing to a small weekend study block prevents Monday overload.'
      })
    }
  }

  // Overdue task recovery recommendation
  const overdueTasks = tasks.filter(t => !t.completed && t.dueDate && new Date(t.dueDate).toISOString().slice(0, 10) < todayStr)
  if (overdueTasks.length > 0) {
    const highestPriorityTask = overdueTasks.sort((a, b) => {
      const prioMap = { 'HIGH': 3, 'MEDIUM': 2, 'LOW': 1 }
      return (prioMap[b.priority] || 0) - (prioMap[a.priority] || 0)
    })[0]

    recommendations.push({
      priority: 'HIGH',
      action: `Complete overdue task: "${highestPriorityTask.title}" tomorrow.`,
      rationale: `This task was due on ${new Date(highestPriorityTask.dueDate).toLocaleDateString()} and is locking your progress.`
    })
  }

  // General fallback recommendation
  if (recommendations.length === 0) {
    recommendations.push({
      priority: 'LOW',
      action: 'Maintain your current study streaks and review your syllabus topic weightages.',
      rationale: 'All metrics look solid. Regular syllabus revision will lock in your understanding.'
    })
  }

  return recommendations
}

/**
 * Generate Strengths and Weaknesses
 */
export function calculateStrengthsAndWeaknesses(studyAnalytics, habitAnalytics, goalAnalytics, examsAnalysis) {
  const strengths = []
  const weaknesses = []

  // Study consistency strength
  if (studyAnalytics.studyConsistency >= 75) {
    strengths.push('Excellent study consistency across the period.')
  } else if (studyAnalytics.studyConsistency < 35 && studyAnalytics.numSessions > 0) {
    weaknesses.push('Study consistency is low; study sessions are clustered instead of distributed.')
  }

  // Habit completion strength
  if (habitAnalytics.completionRate >= 80) {
    strengths.push('Very high habit consistency streak.')
  } else if (habitAnalytics.completionRate < 50 && habitAnalytics.details.length > 0) {
    weaknesses.push('Habits are frequently missed; weekend completion rates show drops.')
  }

  // Goal completion strength
  if (goalAnalytics.completionRate >= 80) {
    strengths.push('Superb daily goal completion rate.')
  } else if (goalAnalytics.completionRate < 60 && goalAnalytics.totalCount > 0) {
    weaknesses.push('Struggling to meet daily goal objectives regularly.')
  }

  // Exam prep strength
  const wellPreparedExams = examsAnalysis.filter(ea => ea.daysRemaining >= 0 && ea.prepPercentage >= 75)
  if (wellPreparedExams.length > 0) {
    strengths.push(`Good preparation coverage on ${wellPreparedExams.map(e => e.subjectName).join(', ')}.`);
  }

  const laggingExams = examsAnalysis.filter(ea => ea.daysRemaining >= 0 && ea.prepPercentage < 40)
  laggingExams.forEach(le => {
    weaknesses.push(`Behind schedule on ${le.subjectName} exam preparation.`)
  })

  // Peak session length strength
  if (studyAnalytics.avgSessionDuration >= 45 && studyAnalytics.avgSessionDuration <= 90) {
    strengths.push('Optimal average study session duration (45-90m), boosting retention.')
  }

  // Fallbacks
  if (strengths.length === 0) strengths.push('Beginning tracking productivity patterns.')
  if (weaknesses.length === 0) weaknesses.push('No critical warnings found. Keep up the consistency.')

  return { strengths, weaknesses }
}
