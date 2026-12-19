import { isValidDateKey, isValidTime } from './dateHelpers.js'
import { normalizePetChoice } from './petPreferences.js'
import { normalizeSeasonRegion } from './seasonalAtmosphere.js'
import { normalizeThemePreset } from './themePreferences.js'
import { normalizeAssistantVoice } from './voicePreferences.js'

const priorities = ['Low', 'Medium', 'High']
const repeats = ['none', 'daily', 'weekly', 'monthly']

export const defaultSettings = Object.freeze({
  userName: '',
  theme: 'dark',
  themePreset: 'neural-dark',
  seasonalEffectsEnabled: true,
  seasonRegion: 'india',
  defaultProvider: 'auto',
  defaultModel: '',
  memoryEnabled: true,
  autoApproveLowRisk: false,
  allowAppWebsiteLaunch: true,
  trustedFolders: [],
  allowedApps: ['browser', 'calculator', 'file_explorer', 'notepad', 'settings', 'vscode'],
  notificationsEnabled: true,
  defaultReminderTime: '09:00',
  weekStartsOn: 1,
  availableStart: '09:00',
  availableEnd: '18:00',
  voiceRepliesEnabled: true,
  voiceSpeed: 1,
  autoSendVoiceRequests: true,
  autoRunSafeActions: true,
  microphoneDeviceId: '',
  collegeMailProvider: 'gmail',
  collegeMailAccount: '',
  manualLocation: '',
  locationPermission: false,
  minimizeToTray: true,
  launchOnStartup: false,
  globalShortcut: 'Alt+Space',
  wakeWordEnabled: false,
  backgroundActivityEnabled: true,
  proactiveSuggestionsEnabled: true,
  quietHoursEnabled: false,
  quietHoursStart: '22:00',
  quietHoursEnd: '07:00',
  briefingEnabled: false,
  briefingTime: '08:00',
  briefingCalendar: true,
  briefingTasks: true,
  briefingReminders: true,
  briefingProjects: true,
  briefingWeather: false,
  briefingNews: false,
  assistantVoice: 'hannah',
  petCharacter: 'kavi-adventurer',
  petVisible: false,
  onboardingComplete: false,
})

export function createId(prefix = 'item') {
  return `${prefix}-${globalThis.crypto?.randomUUID?.() || `${Date.now()}-${Math.random().toString(16).slice(2)}`}`
}

export function isPlainObject(value) {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value)
}

export function cleanText(value, max = 500) {
  return typeof value === 'string' ? value.trim().slice(0, max) : ''
}

function validTimestamp(value) {
  return typeof value === 'string' && !Number.isNaN(Date.parse(value))
}

export function validateTask(value) {
  return isPlainObject(value) && cleanText(value.id, 120).length > 0 &&
    cleanText(value.title, 140).length > 0 &&
    (value.description === undefined || typeof value.description === 'string') &&
    (value.dueDate === '' || isValidDateKey(value.dueDate)) &&
    (value.dueTime === '' || isValidTime(value.dueTime)) &&
    priorities.includes(value.priority) && typeof value.completed === 'boolean' &&
    validTimestamp(value.createdAt) && validTimestamp(value.updatedAt)
}

export function validateNote(value) {
  return isPlainObject(value) && cleanText(value.id, 120).length > 0 &&
    cleanText(value.title, 140).length > 0 && typeof value.content === 'string' &&
    typeof value.pinned === 'boolean' && validTimestamp(value.createdAt) && validTimestamp(value.updatedAt)
}

export function validateHabit(value) {
  return isPlainObject(value) && cleanText(value.id, 120).length > 0 &&
    cleanText(value.name, 140).length > 0 && ['daily', 'selected'].includes(value.frequency) &&
    Array.isArray(value.selectedDays) && value.selectedDays.every((day) => Number.isInteger(day) && day >= 0 && day <= 6) &&
    Array.isArray(value.completedDates) && value.completedDates.every(isValidDateKey) && validTimestamp(value.createdAt)
}

export function validateReminder(value) {
  return isPlainObject(value) && cleanText(value.id, 120).length > 0 &&
    cleanText(value.title, 140).length > 0 && isValidDateKey(value.date) && isValidTime(value.time) &&
    repeats.includes(value.repeat) && typeof value.enabled === 'boolean' && validTimestamp(value.createdAt)
}

export function validateActivity(value) {
  return isPlainObject(value) && cleanText(value.id, 120).length > 0 &&
    cleanText(value.title, 140).length > 0 && isValidDateKey(value.date) &&
    (value.time === '' || isValidTime(value.time)) && validTimestamp(value.createdAt)
}

export function normalizeSettings(value) {
  if (!isPlainObject(value)) return { ...defaultSettings }
  return {
    userName: cleanText(value.userName, 80),
    theme: value.theme === 'light' ? 'light' : 'dark',
    themePreset: normalizeThemePreset(value.themePreset),
    seasonalEffectsEnabled: value.seasonalEffectsEnabled !== false,
    seasonRegion: normalizeSeasonRegion(value.seasonRegion),
    defaultProvider: ['auto', 'openai', 'groq', 'gemini', 'anthropic', 'deepseek', 'mistral', 'openrouter', 'custom'].includes(value.defaultProvider) ? value.defaultProvider : 'auto',
    defaultModel: cleanText(value.defaultModel, 120),
    memoryEnabled: value.memoryEnabled !== false,
    autoApproveLowRisk: value.autoApproveLowRisk === true,
    allowAppWebsiteLaunch: 'allowAppWebsiteLaunch' in value
      ? value.allowAppWebsiteLaunch !== false
      : value.autoRunSafeActions !== false,
    trustedFolders: Array.isArray(value.trustedFolders)
      ? [...new Set(value.trustedFolders.map((item) => cleanText(item, 500)).filter((f) => f && !f.includes('..')))]
      : [],
    allowedApps: Array.isArray(value.allowedApps)
      ? [...new Set(value.allowedApps.map((item) => cleanText(item, 40)).filter(Boolean))]
      : [...defaultSettings.allowedApps],
    notificationsEnabled: value.notificationsEnabled !== false,
    defaultReminderTime: isValidTime(value.defaultReminderTime) ? value.defaultReminderTime : '09:00',
    weekStartsOn: value.weekStartsOn === 0 ? 0 : 1,
    availableStart: isValidTime(value.availableStart) ? value.availableStart : '09:00',
    availableEnd: isValidTime(value.availableEnd) ? value.availableEnd : '18:00',
    voiceRepliesEnabled: value.voiceRepliesEnabled !== false,
    voiceSpeed: Number.isFinite(Number(value.voiceSpeed)) ? Math.min(1.6, Math.max(0.7, Number(value.voiceSpeed))) : 1,
    autoSendVoiceRequests: true,
    autoRunSafeActions: 'allowAppWebsiteLaunch' in value
      ? value.allowAppWebsiteLaunch !== false
      : value.autoRunSafeActions !== false,
    microphoneDeviceId: cleanText(value.microphoneDeviceId, 512),
    collegeMailProvider: value.collegeMailProvider === 'outlook' ? 'outlook' : 'gmail',
    collegeMailAccount: /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanText(value.collegeMailAccount, 254))
      ? cleanText(value.collegeMailAccount, 254).toLowerCase()
      : '',
    manualLocation: cleanText(value.manualLocation, 120),
    locationPermission: value.locationPermission === true,
    minimizeToTray: value.minimizeToTray !== false,
    launchOnStartup: value.launchOnStartup === true,
    globalShortcut: cleanText(value.globalShortcut, 40) || 'Alt+Space',
    wakeWordEnabled: value.wakeWordEnabled === true,
    backgroundActivityEnabled: value.backgroundActivityEnabled !== false,
    proactiveSuggestionsEnabled: value.proactiveSuggestionsEnabled !== false,
    quietHoursEnabled: value.quietHoursEnabled === true,
    quietHoursStart: isValidTime(value.quietHoursStart) ? value.quietHoursStart : '22:00',
    quietHoursEnd: isValidTime(value.quietHoursEnd) ? value.quietHoursEnd : '07:00',
    briefingEnabled: value.briefingEnabled === true,
    briefingTime: isValidTime(value.briefingTime) ? value.briefingTime : '08:00',
    briefingCalendar: value.briefingCalendar !== false,
    briefingTasks: value.briefingTasks !== false,
    briefingReminders: value.briefingReminders !== false,
    briefingProjects: value.briefingProjects !== false,
    briefingWeather: value.briefingWeather === true,
    briefingNews: value.briefingNews === true,
    assistantVoice: normalizeAssistantVoice(value.assistantVoice),
    petCharacter: normalizePetChoice(value.petCharacter),
    petVisible: value.petVisible === true,
    onboardingComplete: value.onboardingComplete === true && cleanText(value.userName, 80).length > 0,
  }
}
