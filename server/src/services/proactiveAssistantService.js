import { getPrisma } from '../config/database.js'
import { notFound } from '../utils/apiError.js'
import { dateKeyInZone, dayRangeUtc } from '../utils/timeZone.js'
import { getUserProfile } from './userService.js'
import { getUserPreferences } from './preferenceService.js'

const terminalStatuses = new Set(['COMPLETED', 'FAILED', 'CANCELLED'])

function timeFor(date, timeZone) {
  return new Intl.DateTimeFormat('en-IN', { timeZone, hour: 'numeric', minute: '2-digit' }).format(date)
}

function jobOutput(job) {
  return { ...job, status: String(job.status).toLowerCase() }
}

export async function listProactiveJobs(userId) {
  const jobs = await getPrisma().proactiveJob.findMany({
    where: { userId },
    orderBy: [{ scheduledAt: { sort: 'asc', nulls: 'last' } }, { updatedAt: 'desc' }],
    take: 100,
  })
  return jobs.map(jobOutput)
}

export async function createProactiveJob(userId, input) {
  const prisma = getPrisma()
  const data = {
    userId,
    type: input.type,
    status: input.requiresApproval ? 'NEEDS_APPROVAL' : 'WAITING',
    title: input.title,
    detail: input.detail || null,
    payload: input.payload || {},
    scheduledAt: input.scheduledAt ? new Date(input.scheduledAt) : null,
    recurrence: input.recurrence || null,
    dedupeKey: input.dedupeKey || null,
    requiresApproval: Boolean(input.requiresApproval),
  }
  // A dedupe key makes scheduler retries idempotent while keeping the user in control.
  if (data.dedupeKey) {
    const existing = await prisma.proactiveJob.findFirst({ where: { userId, dedupeKey: data.dedupeKey } })
    if (existing) return jobOutput(existing)
  }
  return jobOutput(await prisma.proactiveJob.create({ data }))
}

export async function updateProactiveJobStatus(userId, id, input) {
  const prisma = getPrisma()
  const existing = await prisma.proactiveJob.findFirst({ where: { id, userId } })
  if (!existing) throw notFound('Background job')
  if (terminalStatuses.has(existing.status)) return jobOutput(existing)
  const status = input.status
  const data = {
    status,
    detail: input.detail ?? existing.detail,
    lastError: input.lastError ?? existing.lastError,
    startedAt: status === 'RUNNING' ? new Date() : existing.startedAt,
    completedAt: terminalStatuses.has(status) ? new Date() : null,
  }
  return jobOutput(await prisma.proactiveJob.update({ where: { id }, data }))
}

export async function cancelProactiveJob(userId, id) {
  return updateProactiveJobStatus(userId, id, { status: 'CANCELLED', detail: 'Cancelled by user.' })
}

export async function recoverProactiveJobs(userId) {
  const prisma = getPrisma()
  // Work was never silently re-run: interrupted work is resumable only after review.
  const result = await prisma.proactiveJob.updateMany({
    where: { userId, status: 'RUNNING' },
    data: { status: 'NEEDS_APPROVAL', lastError: 'Interrupted by a restart; review before resuming.' },
  })
  return { recovered: result.count }
}

export async function buildDailyBriefing(userId, { includeWeather = false, includeNews = false } = {}) {
  const prisma = getPrisma()
  const [user, preferences] = await Promise.all([getUserProfile(userId), getUserPreferences(userId)])
  const today = dateKeyInZone(new Date(), user.timeZone)
  const range = dayRangeUtc(today, user.timeZone)
  const [calendar, tasks, reminders, projects] = await Promise.all([
    preferences.briefingCalendar
      ? prisma.calendarActivity.findMany({ where: { userId, date: today }, orderBy: [{ time: 'asc' }, { createdAt: 'asc' }] })
      : [],
    preferences.briefingTasks
      ? prisma.task.findMany({ where: { userId, completed: false, OR: [{ dueDate: { gte: range.start, lt: range.end } }, { dueDate: { lt: range.start } }] }, orderBy: [{ dueDate: 'asc' }, { priority: 'desc' }], take: 20 })
      : [],
    preferences.briefingReminders
      ? prisma.reminder.findMany({ where: { userId, enabled: true, scheduledAt: { gte: range.start, lt: range.end } }, orderBy: { scheduledAt: 'asc' }, take: 20 })
      : [],
    preferences.briefingProjects
      ? prisma.project.findMany({ where: { userId, status: 'ACTIVE' }, include: { tasks: { where: { completed: false }, select: { id: true } } }, orderBy: { updatedAt: 'desc' }, take: 8 })
      : [],
  ])
  // Weather and news remain explicitly opt-in. This API deliberately does not fetch either;
  // clients may enrich the briefing only with an approved provider/permission.
  return {
    date: today,
    timeZone: user.timeZone,
    calendar: calendar.map((item) => ({ ...item, timeLabel: item.time || 'All day' })),
    pendingTasks: tasks.map((task) => ({ ...task, dueLabel: task.dueDate ? timeFor(task.dueDate, user.timeZone) : 'No due time' })),
    reminders: reminders.map((reminder) => ({ ...reminder, timeLabel: timeFor(reminder.scheduledAt, user.timeZone) })),
    projects: projects.map(({ tasks: projectTasks, ...project }) => ({ ...project, pendingTaskCount: projectTasks.length })),
    requestedIntegrations: {
      weather: Boolean(includeWeather && preferences.briefingWeather),
      news: Boolean(includeNews && preferences.briefingNews),
    },
  }
}
