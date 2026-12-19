import { formatTime, isReminderDueOn, localDateKey } from './dateHelpers.js'

const priorityRank = { High: 0, Medium: 1, Low: 2 }

function minutes(value) {
  const [hour, minute] = value.split(':').map(Number)
  return hour * 60 + minute
}

function timeValue(total) {
  const normalized = Math.min(23 * 60 + 59, Math.max(0, total))
  return `${String(Math.floor(normalized / 60)).padStart(2, '0')}:${String(normalized % 60).padStart(2, '0')}`
}

export function buildDailyPlan({ tasks, reminders, settings }, today = localDateKey()) {
  const dueTasks = tasks
    .filter((task) => !task.completed && task.dueDate === today)
    .sort((a, b) => priorityRank[a.priority] - priorityRank[b.priority] || (a.dueTime || '23:59').localeCompare(b.dueTime || '23:59'))
  const alerts = reminders
    .filter((reminder) => reminder.enabled && isReminderDueOn(reminder, today))
    .sort((a, b) => a.time.localeCompare(b.time))

  let cursor = minutes(settings.availableStart)
  const end = minutes(settings.availableEnd)
  const blocks = []
  dueTasks.forEach((task, index) => {
    const duration = task.priority === 'High' ? 75 : 50
    if (cursor + duration > end) return
    blocks.push({ id: `plan-task-${task.id}`, type: 'task', sourceId: task.id, title: task.title, start: timeValue(cursor), end: timeValue(cursor + duration), priority: task.priority })
    cursor += duration
    if (index < dueTasks.length - 1 && cursor + 10 <= end) {
      blocks.push({ id: `plan-break-${index}`, type: 'break', title: 'Short break', start: timeValue(cursor), end: timeValue(cursor + 10) })
      cursor += 10
    }
  })
  alerts.forEach((reminder) => {
    blocks.push({ id: `plan-reminder-${reminder.id}`, type: 'reminder', sourceId: reminder.id, title: reminder.title, start: reminder.time, end: reminder.time })
  })
  return blocks.sort((a, b) => a.start.localeCompare(b.start))
}

export function describePlan(blocks) {
  return blocks.map((block) => `${formatTime(block.start)} — ${block.title}`).join('\n')
}
