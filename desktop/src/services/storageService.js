import {
  defaultSettings,
  normalizeSettings,
  validateActivity,
  validateHabit,
  validateNote,
  validateReminder,
  validateTask,
} from '../utils/validation.js'

export const BACKUP_SCHEMA_VERSION = 2
const CACHE_USER_KEY = 'mymate_cache_user_id'

const keys = Object.freeze({
  tasks: 'mymate_tasks',
  notes: 'mymate_notes',
  habits: 'mymate_habits',
  reminders: 'mymate_reminders',
  activities: 'mymate_activities',
  projects: 'mymate_projects',
  settings: 'mymate_settings',
})

const validators = {
  tasks: validateTask,
  notes: validateNote,
  habits: validateHabit,
  reminders: validateReminder,
  activities: validateActivity,
  projects: (value) => value && typeof value === 'object' && typeof value.name === 'string',
}

function safeParse(raw, fallback) {
  try {
    return raw ? JSON.parse(raw) : fallback
  } catch {
    return fallback
  }
}

function readCollection(name) {
  const parsed = safeParse(localStorage.getItem(keys[name]), [])
  return Array.isArray(parsed) ? parsed.filter(validators[name]) : []
}

export function loadAllData() {
  return {
    tasks: readCollection('tasks'),
    notes: readCollection('notes'),
    habits: readCollection('habits'),
    reminders: readCollection('reminders'),
    activities: readCollection('activities'),
    projects: readCollection('projects'),
    settings: normalizeSettings(safeParse(localStorage.getItem(keys.settings), defaultSettings)),
  }
}

export function saveCollection(name, records = []) {
  const safeRecords = Array.isArray(records) ? records : []
  if (!keys[name] || !validators[name]) throw new Error('Unsupported storage collection')
  localStorage.setItem(keys[name], JSON.stringify(safeRecords.filter(validators[name])))
}

export function saveSettings(settings) {
  localStorage.setItem(keys.settings, JSON.stringify(normalizeSettings(settings)))
}

export function createBackup(data) {
  return {
    schemaVersion: BACKUP_SCHEMA_VERSION,
    exportedAt: new Date().toISOString(),
    app: 'MAX',
    data: {
      tasks: data.tasks || [],
      notes: data.notes || [],
      habits: data.habits || [],
      reminders: data.reminders || [],
      activities: data.activities || [],
      projects: data.projects || [],
      settings: normalizeSettings(data.settings),
    },
  }
}

export function validateBackup(value) {
  if (!value || ![1, BACKUP_SCHEMA_VERSION].includes(value.schemaVersion) || !['MAX', 'MyMate AI'].includes(value.app) || !value.data) {
    return { valid: false, error: 'This is not a supported MAX backup.' }
  }
  for (const name of ['tasks', 'notes', 'habits', 'reminders', 'activities']) {
    const records = value.data[name]
    if (!Array.isArray(records) || !records.every(validators[name])) {
      return { valid: false, error: `The backup contains invalid ${name}.` }
    }
  }
  return { valid: true, data: { ...value.data, projects: Array.isArray(value.data.projects) ? value.data.projects : [], settings: normalizeSettings(value.data.settings) } }
}

export function replaceAllData(data) {
  Object.keys(validators).forEach((name) => {
    if (Array.isArray(data[name])) saveCollection(name, data[name])
  })
  saveSettings(data.settings)
}

export function clearAllData() {
  Object.values(keys).forEach((key) => localStorage.removeItem(key))
  localStorage.removeItem(CACHE_USER_KEY)
}

export function prepareUserCache(userId) {
  const current = localStorage.getItem(CACHE_USER_KEY)
  if (current && current !== userId) Object.values(keys).forEach((key) => localStorage.removeItem(key))
  localStorage.setItem(CACHE_USER_KEY, userId)
}

export function getCacheUserId() {
  return localStorage.getItem(CACHE_USER_KEY)
}

export function downloadBackup(data) {
  const blob = new Blob([JSON.stringify(createBackup(data), null, 2)], { type: 'application/json' })
  const link = document.createElement('a')
  link.href = URL.createObjectURL(blob)
  link.download = `max-backup-${new Date().toISOString().slice(0, 10)}.json`
  link.click()
  URL.revokeObjectURL(link.href)
}
