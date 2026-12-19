const fs = require('node:fs')
const path = require('node:path')
const crypto = require('node:crypto')

const ALLOWED_GLOBAL_SHORTCUTS = new Set([
  'Alt+Space',
  'CommandOrControl+Shift+Space',
  'CommandOrControl+Alt+M',
  'CommandOrControl+Shift+M',
])

const DEFAULT_BACKGROUND_CONFIG = Object.freeze({
  minimizeToTray: true,
  launchOnStartup: false,
  globalShortcut: 'Alt+Space',
  backgroundActivityEnabled: true,
  quietHoursEnabled: false,
  quietHoursStart: '22:00',
  quietHoursEnd: '07:00',
})

const TERMINAL_STATUSES = new Set(['completed', 'failed', 'cancelled'])
const JOB_STATUSES = new Set(['waiting', 'running', 'needs_approval', 'completed', 'failed', 'cancelled'])

function validTime(value, fallback) {
  return /^([01]\d|2[0-3]):[0-5]\d$/.test(String(value || '')) ? value : fallback
}

function sanitizeBackgroundConfig(input = {}) {
  const shortcut = typeof input.globalShortcut === 'string' && ALLOWED_GLOBAL_SHORTCUTS.has(input.globalShortcut)
    ? input.globalShortcut
    : DEFAULT_BACKGROUND_CONFIG.globalShortcut
  return {
    minimizeToTray: input.minimizeToTray !== false,
    launchOnStartup: input.launchOnStartup === true,
    globalShortcut: shortcut,
    backgroundActivityEnabled: input.backgroundActivityEnabled !== false,
    quietHoursEnabled: input.quietHoursEnabled === true,
    quietHoursStart: validTime(input.quietHoursStart, DEFAULT_BACKGROUND_CONFIG.quietHoursStart),
    quietHoursEnd: validTime(input.quietHoursEnd, DEFAULT_BACKGROUND_CONFIG.quietHoursEnd),
  }
}

function isWithinQuietHours(now, config) {
  if (!config.quietHoursEnabled) return false
  const current = now.getHours() * 60 + now.getMinutes()
  const toMinutes = (value) => {
    const [hours, minutes] = value.split(':').map(Number)
    return hours * 60 + minutes
  }
  const start = toMinutes(config.quietHoursStart)
  const end = toMinutes(config.quietHoursEnd)
  if (start === end) return false
  return start < end ? current >= start && current < end : current >= start || current < end
}

function createBackgroundRunner({
  stateDir,
  notify,
  onStateChange,
  applyAutostart,
  applyShortcut,
}) {
  const statePath = path.join(stateDir, 'background-state.json')
  let config = { ...DEFAULT_BACKGROUND_CONFIG }
  let tasks = []
  let activeControllers = new Map()
  let recoveredCount = 0
  let shortcutRegistered = true

  const persist = () => {
    try {
      fs.mkdirSync(stateDir, { recursive: true })
      fs.writeFileSync(
        statePath,
        JSON.stringify({ config, tasks: tasks.slice(0, 40), savedAt: new Date().toISOString() }, null, 2),
        'utf8',
      )
    } catch {
      // Ignore transient disk write failures during exit
    }
  }

  const emitChange = () => {
    persist()
    onStateChange?.(getStatus())
  }

  const load = () => {
    try {
      if (fs.existsSync(statePath)) {
        const raw = JSON.parse(fs.readFileSync(statePath, 'utf8'))
        if (raw?.config) config = sanitizeBackgroundConfig(raw.config)
        if (Array.isArray(raw?.tasks)) {
          tasks = raw.tasks.slice(0, 40).map((task) => {
            if (task && task.status === 'running') {
              recoveredCount += 1
              return {
                ...task,
                status: 'needs_approval',
                detail: 'Interrupted when MAX exited unexpectedly; review before resuming.',
                updatedAt: new Date().toISOString(),
              }
            }
            return task
          })
        }
      }
    } catch {
      config = { ...DEFAULT_BACKGROUND_CONFIG }
      tasks = []
    }
    applyAutostart?.(config.launchOnStartup)
    shortcutRegistered = applyShortcut ? Boolean(applyShortcut(config.globalShortcut)) : true
    if (recoveredCount > 0) {
      notify?.({
        title: 'MAX recovered',
        body: `${recoveredCount} background task${recoveredCount === 1 ? '' : 's'} need your review after restart.`,
      })
    }
    persist()
    return getStatus()
  }

  const getStatus = () => ({
    config: { ...config },
    activeCount: tasks.filter((t) => ['waiting', 'running', 'needs_approval'].includes(t.status)).length,
    recoveredCount,
    tasks: tasks.slice(0, 20),
    allowedShortcuts: [...ALLOWED_GLOBAL_SHORTCUTS],
    shortcutRegistered,
  })

  const updateConfig = (partial = {}) => {
    const prev = config
    config = sanitizeBackgroundConfig({ ...config, ...partial })
    if (config.launchOnStartup !== prev.launchOnStartup) {
      applyAutostart?.(config.launchOnStartup)
    }
    if (config.globalShortcut !== prev.globalShortcut || !shortcutRegistered) {
      shortcutRegistered = applyShortcut ? Boolean(applyShortcut(config.globalShortcut)) : true
    }
    emitChange()
    return { ...getStatus(), shortcutRegistered }
  }

  const registerTask = ({ title, detail = '', source = 'assistant', status = 'running', requiresApproval = false, resumable = true } = {}) => {
    if (!config.backgroundActivityEnabled) {
      throw new Error('Background activity is paused by the user.')
    }
    const cleanTitle = String(title || 'Background task').trim().slice(0, 120)
    const id = `bg-${crypto.randomUUID()}`
    const controller = new AbortController()
    const entry = {
      id,
      title: cleanTitle,
      detail: String(detail || '').slice(0, 240),
      source: String(source || 'assistant').slice(0, 40),
      status: requiresApproval ? 'needs_approval' : (JOB_STATUSES.has(status) ? status : 'waiting'),
      requiresApproval: Boolean(requiresApproval),
      resumable: resumable !== false,
      progress: 0,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    }
    tasks = [entry, ...tasks].slice(0, 40)
    if (entry.status === 'running') activeControllers.set(id, controller)
    emitChange()
    return { id, signal: controller.signal }
  }

  const updateTask = (id, patch = {}) => {
    const index = tasks.findIndex((t) => t.id === id)
    if (index === -1) return null
    const next = {
      ...tasks[index],
      ...patch,
      updatedAt: new Date().toISOString(),
    }
    tasks = [...tasks.slice(0, index), next, ...tasks.slice(index + 1)]
    if (!JOB_STATUSES.has(next.status)) throw new Error('Invalid background task status.')
    if (TERMINAL_STATUSES.has(next.status)) {
      activeControllers.delete(id)
      if (next.status === 'completed') {
        notify?.({ title: 'MAX', body: `Your background task “${next.title}” is complete.` })
      } else if (next.status === 'failed') {
        notify?.({ title: 'MAX', body: `“${next.title}” needs attention. ${next.detail || 'Review it when you’re ready.'}` })
      }
    }
    emitChange()
    return next
  }

  const cancelTask = (id) => {
    const controller = activeControllers.get(id)
    if (controller) {
      controller.abort()
      activeControllers.delete(id)
    }
    const updated = updateTask(id, {
      status: 'cancelled',
      detail: 'Cancelled by user.',
    })
    return Boolean(updated)
  }

  const clearCompletedTasks = () => {
    tasks = tasks.filter((t) => ['waiting', 'running', 'needs_approval'].includes(t.status))
    recoveredCount = 0
    emitChange()
    return getStatus()
  }

  const shutdown = () => {
    for (const [id, controller] of activeControllers.entries()) {
      controller.abort()
      const idx = tasks.findIndex((t) => t.id === id)
      if (idx !== -1 && tasks[idx].status === 'running') {
        tasks[idx] = {
          ...tasks[idx],
          status: tasks[idx].resumable ? 'needs_approval' : 'cancelled',
          detail: tasks[idx].resumable ? 'Paused on application exit; review before resuming.' : 'Stopped on application exit.',
          updatedAt: new Date().toISOString(),
        }
      }
    }
    activeControllers.clear()
    persist()
  }

  return {
    load,
    getStatus,
    updateConfig,
    registerTask,
    updateTask,
    cancelTask,
    clearCompletedTasks,
    shutdown,
  }
}

module.exports = {
  ALLOWED_GLOBAL_SHORTCUTS,
  DEFAULT_BACKGROUND_CONFIG,
  createBackgroundRunner,
  sanitizeBackgroundConfig,
  isWithinQuietHours,
}
