import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react'
import { useAuth } from './AuthContext.jsx'
import { activityApi } from '../services/activityApi.js'
import { habitApi } from '../services/habitApi.js'
import { noteApi } from '../services/noteApi.js'
import { reminderApi } from '../services/reminderApi.js'
import { taskApi } from '../services/taskApi.js'
import { projectApi } from '../services/projectApi.js'
import { preferenceApi } from '../services/preferenceApi.js'
import { fetchServerData } from '../services/syncService.js'
import { cancelDesktopReminder, scheduleDesktopReminder } from '../services/desktopService.js'
import { clearAllData, loadAllData, prepareUserCache, replaceAllData, saveCollection, saveSettings } from '../services/storageService.js'
import { localDateKey } from '../utils/dateHelpers.js'
import { toggleHabitDate } from '../utils/habitHelpers.js'
import { detectSeason } from '../utils/seasonalAtmosphere.js'
import { createId, normalizeSettings } from '../utils/validation.js'

const AppDataContext = createContext(null)

export function AppDataProvider({ children }) {
  const { user, status: authStatus } = useAuth()
  const [data, setData] = useState(() => loadAllData())
  const [syncState, setSyncState] = useState({ status: 'local', message: '', lastSyncedAt: null })

  const updateCollection = useCallback((name, updater) => {
    setData((current) => {
      const next = typeof updater === 'function' ? updater(current[name]) : updater
      saveCollection(name, next)
      return { ...current, [name]: next }
    })
  }, [])

  const reportError = useCallback((error) => {
    setSyncState((current) => ({ ...current, status: error.offline ? 'offline' : 'error', message: error.message }))
    return error
  }, [])

  const requireWritable = useCallback(() => {
    if (!user) throw new Error('Sign in before changing data.')
    if (authStatus === 'offline-authenticated' || syncState.status === 'offline') throw new Error('MAX is offline. Cached data is read-only until synchronization returns.')
  }, [user, authStatus, syncState.status])

  const syncFromServer = useCallback(async ({ quiet = false } = {}) => {
    if (!user) return null
    if (!quiet) setSyncState((current) => ({ ...current, status: 'syncing', message: '' }))
    try {
      prepareUserCache(user.id)
      const serverData = await fetchServerData()
      const { serverDashboard, serverProgress, serverPreferences, ...collections } = serverData
      const syncedAt = new Date().toISOString()
      setData((current) => {
        const prefPatch = serverPreferences
          ? {
            defaultProvider: serverPreferences.defaultProvider || current.settings.defaultProvider,
            defaultModel: serverPreferences.defaultModel || '',
            memoryEnabled: serverPreferences.memoryEnabled !== false,
            autoApproveLowRisk: Boolean(serverPreferences.autoApproveLowRisk),
            allowAppWebsiteLaunch: serverPreferences.allowAppWebsiteLaunch !== false,
            autoRunSafeActions: serverPreferences.allowAppWebsiteLaunch !== false,
            trustedFolders: Array.isArray(serverPreferences.trustedFolders) ? serverPreferences.trustedFolders : [],
            allowedApps: Array.isArray(serverPreferences.allowedApps) ? serverPreferences.allowedApps : current.settings.allowedApps,
            collegeMailProvider: serverPreferences.defaultMailProvider || current.settings.collegeMailProvider,
            collegeMailAccount: serverPreferences.defaultMailAccount || current.settings.collegeMailAccount,
            voiceRepliesEnabled: serverPreferences.voiceRepliesEnabled !== false,
            assistantVoice: serverPreferences.assistantVoice || current.settings.assistantVoice,
            theme: serverPreferences.theme === 'light' ? 'light' : 'dark',
            manualLocation: serverPreferences.manualLocation || '',
            locationPermission: Boolean(serverPreferences.locationPermission),
            minimizeToTray: serverPreferences.minimizeToTray !== false,
            launchOnStartup: Boolean(serverPreferences.launchOnStartup),
            globalShortcut: serverPreferences.globalShortcut || current.settings.globalShortcut,
            wakeWordEnabled: Boolean(serverPreferences.wakeWordEnabled),
            seasonalEffectsEnabled: serverPreferences.seasonalEffectsEnabled !== false,
            seasonRegion: serverPreferences.seasonRegion || current.settings.seasonRegion,
            backgroundActivityEnabled: serverPreferences.backgroundActivityEnabled !== false,
            proactiveSuggestionsEnabled: serverPreferences.proactiveSuggestionsEnabled !== false,
            quietHoursEnabled: Boolean(serverPreferences.quietHoursEnabled),
            quietHoursStart: serverPreferences.quietHoursStart || current.settings.quietHoursStart,
            quietHoursEnd: serverPreferences.quietHoursEnd || current.settings.quietHoursEnd,
            briefingEnabled: Boolean(serverPreferences.briefingEnabled),
            briefingTime: serverPreferences.briefingTime || current.settings.briefingTime,
            briefingCalendar: serverPreferences.briefingCalendar !== false,
            briefingTasks: serverPreferences.briefingTasks !== false,
            briefingReminders: serverPreferences.briefingReminders !== false,
            briefingProjects: serverPreferences.briefingProjects !== false,
            briefingWeather: Boolean(serverPreferences.briefingWeather),
            briefingNews: Boolean(serverPreferences.briefingNews),
          }
          : {}
        const settings = normalizeSettings({ ...current.settings, ...prefPatch, userName: user.name, onboardingComplete: true })
        const next = { ...current, ...collections, serverDashboard, serverProgress, settings }
        Object.entries(collections).forEach(([name, records]) => {
          if (['tasks', 'notes', 'habits', 'reminders', 'activities', 'projects'].includes(name)) {
            saveCollection(name, records)
          }
        })
        saveSettings(settings)
        return next
      })
      collections.reminders.forEach((reminder) => reminder.enabled && scheduleDesktopReminder(reminder, data.settings.notificationsEnabled).catch(() => {}))
      setSyncState({ status: 'online', message: '', lastSyncedAt: syncedAt })
      return serverData
    } catch (error) {
      reportError(error)
      return null
    }
  }, [user, data.settings.notificationsEnabled, reportError])

  useEffect(() => {
    document.documentElement.dataset.theme = data.settings.theme
    document.documentElement.dataset.themePreset = data.settings.themePreset
    document.documentElement.dataset.season = data.settings.seasonalEffectsEnabled !== false
      ? detectSeason(new Date(), data.settings.seasonRegion || 'india')
      : 'off'
  }, [data.settings.theme, data.settings.themePreset, data.settings.seasonalEffectsEnabled, data.settings.seasonRegion])

  useEffect(() => {
    if (user) syncFromServer()
  }, [user?.id])

  useEffect(() => {
    const online = () => syncFromServer({ quiet: true })
    const offline = () => setSyncState((current) => ({ ...current, status: 'offline', message: 'You are offline. Cached data is read-only.' }))
    const storageChanged = (event) => {
      if (event.key !== 'mymate_settings' || !event.newValue) return
      try {
        const settings = normalizeSettings(JSON.parse(event.newValue))
        setData((current) => ({ ...current, settings }))
      } catch {
        // Ignore malformed cross-window updates.
      }
    }
    const logout = () => { data.reminders.forEach((reminder) => cancelDesktopReminder(reminder.id).catch(() => {})); clearAllData(); setData(loadAllData()); setSyncState({ status: 'local', message: '', lastSyncedAt: null }) }
    window.addEventListener('online', online); window.addEventListener('offline', offline); window.addEventListener('storage', storageChanged); window.addEventListener('mymate:logout', logout)
    return () => { window.removeEventListener('online', online); window.removeEventListener('offline', offline); window.removeEventListener('storage', storageChanged); window.removeEventListener('mymate:logout', logout) }
  }, [syncFromServer, data.reminders])

  const addTask = useCallback(async (input) => {
    requireWritable()
    if (!String(input.title || '').trim()) throw new Error('Task title is required.')
    try { const record = await taskApi.create(input); updateCollection('tasks', (items) => [record, ...items]); return record } catch (error) { throw reportError(error) }
  }, [requireWritable, updateCollection, reportError])
  const updateTask = useCallback(async (id, input) => { requireWritable(); try { const record = await taskApi.update(id, input); updateCollection('tasks', (items) => items.map((item) => item.id === id ? record : item)); return record } catch (error) { throw reportError(error) } }, [requireWritable, updateCollection, reportError])
  const toggleTask = useCallback(async (id) => { requireWritable(); const existing = data.tasks.find((item) => item.id === id); if (!existing) return; try { const record = await taskApi.complete(id, !existing.completed); updateCollection('tasks', (items) => items.map((item) => item.id === id ? record : item)) } catch (error) { throw reportError(error) } }, [requireWritable, data.tasks, updateCollection, reportError])
  const deleteTask = useCallback(async (id) => { requireWritable(); try { await taskApi.remove(id); updateCollection('tasks', (items) => items.filter((item) => item.id !== id)) } catch (error) { throw reportError(error) } }, [requireWritable, updateCollection, reportError])

  const addNote = useCallback(async (input) => { requireWritable(); if (!String(input.title || '').trim()) throw new Error('Note title is required.'); try { const record = await noteApi.create(input); updateCollection('notes', (items) => [record, ...items]); return record } catch (error) { throw reportError(error) } }, [requireWritable, updateCollection, reportError])
  const updateNote = useCallback(async (id, input) => { requireWritable(); try { const record = await noteApi.update(id, input); updateCollection('notes', (items) => items.map((item) => item.id === id ? record : item)); return record } catch (error) { throw reportError(error) } }, [requireWritable, updateCollection, reportError])
  const toggleNotePin = useCallback(async (id) => { requireWritable(); const existing = data.notes.find((item) => item.id === id); if (!existing) return; try { const record = await noteApi.pin(id, !existing.pinned); updateCollection('notes', (items) => items.map((item) => item.id === id ? record : item)) } catch (error) { throw reportError(error) } }, [requireWritable, data.notes, updateCollection, reportError])
  const deleteNote = useCallback(async (id) => { requireWritable(); try { await noteApi.remove(id); updateCollection('notes', (items) => items.filter((item) => item.id !== id)) } catch (error) { throw reportError(error) } }, [requireWritable, updateCollection, reportError])

  const addHabit = useCallback(async (input) => { requireWritable(); if (!String(input.name || '').trim()) throw new Error('Habit name is required.'); try { const record = await habitApi.create(input); updateCollection('habits', (items) => [record, ...items]); return record } catch (error) { throw reportError(error) } }, [requireWritable, updateCollection, reportError])
  const updateHabit = useCallback(async (id, input) => { requireWritable(); try { const record = await habitApi.update(id, input); updateCollection('habits', (items) => items.map((item) => item.id === id ? record : item)); return record } catch (error) { throw reportError(error) } }, [requireWritable, updateCollection, reportError])
  const toggleHabit = useCallback(async (id, date = localDateKey()) => { requireWritable(); const existing = data.habits.find((item) => item.id === id); if (!existing) return; try { if (existing.completedDates.includes(date)) await habitApi.undo(id, date); else await habitApi.complete(id, date); updateCollection('habits', (items) => items.map((item) => item.id === id ? toggleHabitDate(item, date) : item)) } catch (error) { throw reportError(error) } }, [requireWritable, data.habits, updateCollection, reportError])
  const deleteHabit = useCallback(async (id) => { requireWritable(); try { await habitApi.remove(id); updateCollection('habits', (items) => items.filter((item) => item.id !== id)) } catch (error) { throw reportError(error) } }, [requireWritable, updateCollection, reportError])

  const addReminder = useCallback(async (input) => { requireWritable(); if (!String(input.title || '').trim()) throw new Error('Reminder title is required.'); try { const record = await reminderApi.create(input); updateCollection('reminders', (items) => [record, ...items]); await scheduleDesktopReminder(record, data.settings.notificationsEnabled); return record } catch (error) { throw reportError(error) } }, [requireWritable, updateCollection, data.settings.notificationsEnabled, reportError])
  const updateReminder = useCallback(async (id, input) => { requireWritable(); try { const record = await reminderApi.update(id, input); updateCollection('reminders', (items) => items.map((item) => item.id === id ? record : item)); await cancelDesktopReminder(id); await scheduleDesktopReminder(record, data.settings.notificationsEnabled); return record } catch (error) { throw reportError(error) } }, [requireWritable, updateCollection, data.settings.notificationsEnabled, reportError])
  const toggleReminder = useCallback(async (id) => { requireWritable(); const existing = data.reminders.find((item) => item.id === id); if (!existing) return; try { const record = await reminderApi.toggle(id, !existing.enabled); updateCollection('reminders', (items) => items.map((item) => item.id === id ? record : item)); await cancelDesktopReminder(id); if (record.enabled) await scheduleDesktopReminder(record, data.settings.notificationsEnabled) } catch (error) { throw reportError(error) } }, [requireWritable, data.reminders, updateCollection, data.settings.notificationsEnabled, reportError])
  const deleteReminder = useCallback(async (id) => { requireWritable(); try { await reminderApi.remove(id); updateCollection('reminders', (items) => items.filter((item) => item.id !== id)); await cancelDesktopReminder(id) } catch (error) { throw reportError(error) } }, [requireWritable, updateCollection, reportError])

  const addProject = useCallback(async (input) => {
    requireWritable()
    if (!String(input.name || '').trim()) throw new Error('Project name is required.')
    try { const record = await projectApi.create(input); updateCollection('projects', (items) => [record, ...(items || [])]); return record } catch (error) { throw reportError(error) }
  }, [requireWritable, updateCollection, reportError])
  const updateProject = useCallback(async (id, input) => { requireWritable(); try { const record = await projectApi.update(id, input); updateCollection('projects', (items) => (items || []).map((item) => item.id === id ? record : item)); return record } catch (error) { throw reportError(error) } }, [requireWritable, updateCollection, reportError])
  const deleteProject = useCallback(async (id) => { requireWritable(); try { await projectApi.remove(id); updateCollection('projects', (items) => (items || []).filter((item) => item.id !== id)) } catch (error) { throw reportError(error) } }, [requireWritable, updateCollection, reportError])

  const addActivity = useCallback(async (input) => {
    requireWritable()
    const cleanTitle = String(input?.title || '').trim()
    if (!cleanTitle) throw new Error('Activity title is required.')
    try {
      const record = await activityApi.create({ ...input, title: cleanTitle })
      updateCollection('activities', (items) => [record, ...(items || [])])
      return record
    } catch (error) {
      throw reportError(error)
    }
  }, [requireWritable, updateCollection, reportError])

  const deleteActivity = useCallback(async (id) => {
    requireWritable()
    try {
      await activityApi.remove(id)
      updateCollection('activities', (items) => (items || []).filter((item) => item.id !== id))
    } catch (error) {
      throw reportError(error)
    }
  }, [requireWritable, updateCollection, reportError])

  const updateSettings = useCallback((patch) => {
    setData((current) => {
      const settings = normalizeSettings({ ...current.settings, ...patch })
      saveSettings(settings)
      if (user) {
        const remotePatch = {}
        if ('theme' in patch) remotePatch.theme = settings.theme
        if ('defaultProvider' in patch) remotePatch.defaultProvider = settings.defaultProvider
        if ('defaultModel' in patch) remotePatch.defaultModel = settings.defaultModel || null
        if ('memoryEnabled' in patch) remotePatch.memoryEnabled = settings.memoryEnabled
        if ('autoApproveLowRisk' in patch) remotePatch.autoApproveLowRisk = settings.autoApproveLowRisk
        if ('allowAppWebsiteLaunch' in patch || 'autoRunSafeActions' in patch) {
          remotePatch.allowAppWebsiteLaunch = settings.allowAppWebsiteLaunch !== false
        }
        if ('trustedFolders' in patch) remotePatch.trustedFolders = settings.trustedFolders
        if ('allowedApps' in patch) remotePatch.allowedApps = settings.allowedApps
        if ('collegeMailProvider' in patch) remotePatch.defaultMailProvider = settings.collegeMailProvider
        if ('collegeMailAccount' in patch) remotePatch.defaultMailAccount = settings.collegeMailAccount || ''
        if ('voiceRepliesEnabled' in patch) remotePatch.voiceRepliesEnabled = settings.voiceRepliesEnabled
        if ('assistantVoice' in patch) remotePatch.assistantVoice = settings.assistantVoice
        if ('manualLocation' in patch) remotePatch.manualLocation = settings.manualLocation || ''
        if ('locationPermission' in patch) remotePatch.locationPermission = Boolean(settings.locationPermission)
        if ('minimizeToTray' in patch) remotePatch.minimizeToTray = Boolean(settings.minimizeToTray)
        if ('launchOnStartup' in patch) remotePatch.launchOnStartup = Boolean(settings.launchOnStartup)
        if ('globalShortcut' in patch) remotePatch.globalShortcut = settings.globalShortcut
        if ('wakeWordEnabled' in patch) remotePatch.wakeWordEnabled = Boolean(settings.wakeWordEnabled)
        if ('seasonalEffectsEnabled' in patch) remotePatch.seasonalEffectsEnabled = Boolean(settings.seasonalEffectsEnabled)
        if ('seasonRegion' in patch) remotePatch.seasonRegion = settings.seasonRegion
        for (const key of ['backgroundActivityEnabled', 'proactiveSuggestionsEnabled', 'quietHoursEnabled', 'quietHoursStart', 'quietHoursEnd', 'briefingEnabled', 'briefingTime', 'briefingCalendar', 'briefingTasks', 'briefingReminders', 'briefingProjects', 'briefingWeather', 'briefingNews']) {
          if (key in patch) remotePatch[key] = settings[key]
        }
        if (Object.keys(remotePatch).length) {
          void preferenceApi.update(remotePatch).catch(() => {})
        }
      }
      return { ...current, settings }
    })
  }, [user])

  const importData = useCallback((next) => { if (user) throw new Error('Cloud accounts cannot replace server data from a local backup.'); replaceAllData(next); setData(next) }, [user])
  const resetData = useCallback(() => { data.reminders.forEach((reminder) => cancelDesktopReminder(reminder.id).catch(() => {})); clearAllData(); if (user) prepareUserCache(user.id); setData(loadAllData()); if (user) syncFromServer() }, [data.reminders, user, syncFromServer])

  const actions = useMemo(() => ({
    addTask, updateTask, toggleTask, deleteTask,
    addNote, updateNote, toggleNotePin, deleteNote,
    addHabit, updateHabit, toggleHabit, deleteHabit,
    addReminder, updateReminder, toggleReminder, deleteReminder,
    addProject, updateProject, deleteProject,
    addActivity, deleteActivity, updateSettings,
    importData, resetData, syncFromServer,
  }), [
    addTask, updateTask, toggleTask, deleteTask,
    addNote, updateNote, toggleNotePin, deleteNote,
    addHabit, updateHabit, toggleHabit, deleteHabit,
    addReminder, updateReminder, toggleReminder, deleteReminder,
    addProject, updateProject, deleteProject,
    addActivity, deleteActivity, updateSettings,
    importData, resetData, syncFromServer,
  ])

  return <AppDataContext.Provider value={{ ...data, syncState, actions }}>{children}</AppDataContext.Provider>
}

export function useAppData() {
  const context = useContext(AppDataContext)
  if (!context) throw new Error('useAppData must be used inside AppDataProvider')
  return context
}
