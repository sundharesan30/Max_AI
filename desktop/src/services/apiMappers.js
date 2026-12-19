import { localDateKey } from '../utils/dateHelpers.js'

function localTime(value) {
  const date = new Date(value)
  return `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`
}

function capitalize(value) {
  return value ? value.charAt(0) + value.slice(1).toLowerCase() : value
}

export function taskFromApi(task) {
  return { ...task, priority: capitalize(task.priority), dueDate: task.dueDate ? localDateKey(task.dueDate) : '', dueTime: task.dueDate ? localTime(task.dueDate) : '' }
}

export function taskToApi(task) {
  const dueDate = task.dueDate
    ? new Date(`${task.dueDate}T${task.dueTime || '12:00'}:00`).toISOString()
    : null
  return { title: task.title, description: task.description || '', category: task.category || 'General', priority: String(task.priority || 'Medium').toUpperCase(), dueDate }
}

export function noteFromApi(note) { return note }
export function noteToApi(note) { return { title: note.title, content: note.content || '', category: note.category || 'General' } }

export function habitFromApi(habit) {
  return { ...habit, frequency: habit.frequency === 'SELECTED_DAYS' ? 'selected' : 'daily', completedDates: habit.completions || [] }
}
export function habitToApi(habit) { return { name: habit.name, frequency: habit.frequency === 'selected' ? 'SELECTED_DAYS' : 'DAILY', selectedDays: habit.selectedDays || [] } }

export function reminderFromApi(reminder) {
  return { ...reminder, date: localDateKey(reminder.scheduledAt), time: localTime(reminder.scheduledAt), repeat: reminder.repeat.toLowerCase() }
}
export function reminderToApi(reminder) {
  return { title: reminder.title, description: reminder.description || '', scheduledAt: new Date(`${reminder.date}T${reminder.time}:00`).toISOString(), repeat: String(reminder.repeat || 'none').toUpperCase(), enabled: reminder.enabled !== false }
}

export function subjectFromApi(subject) {
  return { ...subject, priority: capitalize(subject.priority) }
}
export function subjectToApi(subject) {
  return { name: subject.name, code: subject.code || '', color: subject.color || '#F43F5E', semester: subject.semester || '', priority: String(subject.priority || 'Medium').toUpperCase() }
}

export function examFromApi(exam) {
  return { ...exam, date: localDateKey(exam.examDate), time: localTime(exam.examDate) }
}
export function examToApi(exam) {
  return { title: exam.title, subjectId: exam.subjectId, examDate: new Date(`${exam.date}T${exam.time || '12:00'}:00`).toISOString(), totalMarks: exam.totalMarks ? parseFloat(exam.totalMarks) : null, targetMarks: exam.targetMarks ? parseFloat(exam.targetMarks) : null, notes: exam.notes || '' }
}

export function syllabusTopicFromApi(topic) { return topic }
export function syllabusTopicToApi(topic) {
  return { unit: topic.unit || '', title: topic.title, completed: Boolean(topic.completed), weightage: parseInt(topic.weightage || 1), subjectId: topic.subjectId }
}

export function studySessionFromApi(session) { return session }
export function studySessionToApi(session) {
  return { title: session.title || '', subjectId: session.subjectId, topicId: session.topicId || null, startedAt: new Date(session.startedAt).toISOString(), endedAt: new Date(session.endedAt).toISOString(), notes: session.notes || '' }
}

export function dailyGoalFromApi(goal) {
  return { ...goal, date: localDateKey(goal.date), priority: capitalize(goal.priority) }
}
export function dailyGoalToApi(goal) {
  return { title: goal.title, date: goal.date, category: goal.category || 'Academic', priority: String(goal.priority || 'Medium').toUpperCase(), completed: Boolean(goal.completed) }
}

