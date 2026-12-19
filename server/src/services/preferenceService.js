import { getPrisma } from '../config/database.js'

const prefInvalidationHooks = new Set()

export function registerPreferenceChangeHook(fn) {
  if (typeof fn === 'function') prefInvalidationHooks.add(fn)
}

const DEFAULT_PREFERENCES = Object.freeze({
  defaultProvider: 'auto',
  defaultModel: null,
  memoryEnabled: true,
  autoApproveLowRisk: false,
  allowAppWebsiteLaunch: true,
  trustedFolders: [],
  allowedApps: ['browser', 'calculator', 'file_explorer', 'notepad', 'settings', 'vscode'],
  defaultMailProvider: 'gmail',
  defaultMailAccount: null,
  voiceRepliesEnabled: true,
  assistantVoice: 'hannah',
  theme: 'dark',
  manualLocation: null,
  locationPermission: false,
  minimizeToTray: true,
  launchOnStartup: false,
  globalShortcut: 'Alt+Space',
  wakeWordEnabled: false,
  seasonalEffectsEnabled: true,
  seasonRegion: 'india',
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
})

export async function getUserPreferences(userId) {
  const prisma = getPrisma()
  let prefs = await prisma.userPreference.findUnique({ where: { userId } })
  if (!prefs) {
    prefs = await prisma.userPreference.create({
      data: {
        userId,
        ...DEFAULT_PREFERENCES,
      },
    })
  }
  return prefs
}

export async function updateUserPreferences(userId, input) {
  const prisma = getPrisma()
  const existing = await prisma.userPreference.findUnique({ where: { userId } })
  const data = { ...input }
  if ('defaultMailAccount' in data && data.defaultMailAccount === '') {
    data.defaultMailAccount = null
  }
  if ('manualLocation' in data && data.manualLocation === '') {
    data.manualLocation = null
  }
  if (Array.isArray(data.trustedFolders)) {
    data.trustedFolders = [...new Set(data.trustedFolders.map((item) => item.trim()).filter(Boolean))]
  }
  if (Array.isArray(data.allowedApps)) {
    data.allowedApps = [...new Set(data.allowedApps)]
  }

  const updated = !existing
    ? await prisma.userPreference.create({
      data: {
        userId,
        ...DEFAULT_PREFERENCES,
        ...data,
      },
    })
    : await prisma.userPreference.update({
      where: { userId },
      data,
    })
  for (const hook of prefInvalidationHooks) {
    try { hook(userId) } catch {}
  }
  return updated
}
