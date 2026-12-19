import { formatDate, formatTime, localDateKey, parseNaturalDate, parseNaturalTime } from './dateHelpers.js'

function titleCase(value) {
  return value ? value.charAt(0).toUpperCase() + value.slice(1).trim() : ''
}

function stripDateTime(value) {
  return value
    .replace(/\b(today|tomorrow)\b/gi, '')
    .replace(/\b\d{4}-\d{2}-\d{2}\b/g, '')
    .replace(/\b\d{1,2}\s+(?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:tember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)(?:\s+\d{4})?\b/gi, '')
    .replace(/\b(?:at\s+)?\d{1,2}(?::\d{2})?\s*(?:am|pm)\b/gi, '')
    .replace(/\b(?:at\s+)\d{1,2}:\d{2}\b/gi, '')
    .replace(/\s+/g, ' ')
    .replace(/[.]+$/, '')
    .trim()
}

function base(action, data, response, requiresConfirmation = true, errors = []) {
  return { action, requiresConfirmation, data, response, errors }
}

export function parseAssistantCommand(input, now = new Date()) {
  const text = String(input || '').trim()
  const lower = text.toLowerCase()
  if (!text) return base('unknown_request', {}, 'Type a command and I’ll help you organize it.', false, ['Command is empty'])

  if (/^(show|list).*(pending|incomplete).*tasks?/.test(lower)) {
    return base('list_pending_tasks', {}, 'Here are your pending tasks.', false)
  }
  if (/^(show|list).*(today).*(tasks?)|^(show|list).*tasks?.*(today)/.test(lower)) {
    return base('list_today_tasks', {}, 'Here are today’s tasks.', false)
  }
  if (/^(show|give|what).*(today|daily).*(summary|activities)|^plan my activities for today/.test(lower)) {
    return base('show_today_summary', {}, 'Here is your summary for today.', false)
  }
  if (/^(plan|schedule) my day/.test(lower)) {
    return base('plan_day', {}, 'I can prepare an editable plan from today’s tasks and reminders.', true)
  }

  const complete = text.match(/^(?:mark|complete|finish)\s+(?:task\s+)?(.+?)(?:\s+as\s+complete)?[.]?$/i)
  if (complete) {
    return base('mark_task_complete', { title: complete[1].trim() }, `I can mark “${complete[1].trim()}” as complete.`)
  }

  const note = text.match(/^(?:save|add|create)\s+(?:a\s+)?note\s*:?\s*(.+)$/i)
  if (note) {
    const content = note[1].trim().replace(/[.]$/, '')
    return base('create_note', { title: titleCase(content.slice(0, 52)), content, category: 'General' }, 'I can save this note.')
  }

  const habit = text.match(/^(?:create|add)\s+(?:a\s+)?(?:(daily)\s+)?habit\s+(?:to\s+)?(.+)$/i)
  if (habit) {
    const name = stripDateTime(habit[2]).replace(/\bevery day\b/i, '').trim()
    const errors = name ? [] : ['Habit name is required']
    return base('create_habit', { name: titleCase(name), frequency: 'daily', selectedDays: [] },
      errors.length ? 'I need a habit name.' : `I can create the daily habit “${titleCase(name)}”.`, true, errors)
  }

  const reminder = text.match(/^(?:remind me to|create|add)(?:\s+(?:a|an))?\s*(?:reminder(?:\s+to)?\s*)?(.+)$/i)
  if (lower.startsWith('remind') || /^(create|add).+reminder/.test(lower)) {
    const raw = reminder?.[1] || text.replace(/^(?:create|add)\s+(?:a\s+)?reminder\s*(?:to)?\s*/i, '')
    const date = parseNaturalDate(text, now) || localDateKey(now)
    const time = parseNaturalTime(text)
    const repeat = /\bevery day|\bdaily\b/i.test(text)
      ? 'daily'
      : /\bevery week|\bweekly\b/i.test(text)
        ? 'weekly'
        : /\bevery month|\bmonthly\b/i.test(text)
          ? 'monthly'
          : 'none'
    const title = stripDateTime(raw).replace(/\bevery (?:day|week|month)\b/gi, '').replace(/\b(?:daily|weekly|monthly)\b/gi, '').trim()
    const errors = []
    if (!title) errors.push('Reminder title is required')
    if (!time) errors.push('Reminder time is required')
    return base('create_reminder', { title: titleCase(title), description: '', date, time, repeat },
      errors.length ? 'Please include what to remember and a time.' : `I can set this ${repeat === 'none' ? '' : `${repeat} `}reminder for ${formatDate(date)} at ${formatTime(time)}.`, true, errors)
  }

  const task = text.match(/^(?:add|create)\s+(?:a\s+)?task\s+(?:to\s+)?(.+)$/i)
  if (task) {
    const dueDate = parseNaturalDate(text, now)
    const dueTime = parseNaturalTime(text)
    const title = stripDateTime(task[1]).trim()
    const errors = title ? [] : ['Task title is required']
    return base('create_task', {
      title: titleCase(title),
      description: '',
      category: 'General',
      priority: /\bhigh priority\b/i.test(text) ? 'High' : /\blow priority\b/i.test(text) ? 'Low' : 'Medium',
      dueDate,
      dueTime,
    }, errors.length ? 'I need a task title.' : `I can add “${titleCase(title)}”${dueDate ? ` for ${formatDate(dueDate)}` : ''}${dueTime ? ` at ${formatTime(dueTime)}` : ''}.`, true, errors)
  }

  if (/^(read|check|show|list).*(unread|inbox|emails?|mails?)/.test(lower)) {
    return base('read_unread_emails', {}, 'Checking your unread emails.', false)
  }

  const emailCmd = text.match(/^(?:send|compose|write)\s+(?:an?\s+)?email\s+(?:to\s+)?([^\s@]+@[^\s@]+\.[^\s@]+)(?:\s+(?:with\s+subject|about)\s+(.+))?$/i)
  if (emailCmd) {
    const recipient = emailCmd[1].trim()
    const topic = emailCmd[2]?.trim() || 'Workspace update'
    return base('compose_email', {
      recipient,
      subject: titleCase(topic),
      body: `Hello,\n\nI am reaching out regarding: ${topic}.\n\nBest regards,`,
    }, 'I have prepared this email action. Please review and confirm to draft and send the email.', true)
  }
  if (/^(?:send|compose|write)\s+(?:an?\s+)?email\b/i.test(lower)) {
    return base('compose_email', {}, 'Please include a valid recipient email address (e.g. name@domain.com) to prepare an email draft.', false, ['Recipient email address is required'])
  }

  return base('unknown_request', {}, 'I can add tasks, notes, habits, reminders, read unread emails, compose email drafts, list tasks, or plan your day.', false)
}

export const supportedAssistantActions = [
  'create_task', 'create_note', 'create_reminder', 'create_habit', 'list_pending_tasks',
  'list_today_tasks', 'show_today_summary', 'mark_task_complete', 'plan_day',
  'read_unread_emails', 'compose_email', 'unknown_request',
]
