const fs = require('node:fs')
const path = require('node:path')
const { app, dialog, ipcMain, screen, shell } = require('electron')
const notificationManager = require('./notificationManager.cjs')
const credentialStore = require('./credentialStore.cjs')
const { openExternalUrl } = require('./externalLinks.cjs')
const { executeDesktopAction } = require('./desktopActions.cjs')
const { discoverWindowsApplications, inspectRunningWindows } = require('./universalLauncher.cjs')
const { assertTrustedPath, cancelAgentRun, executeAgentStep, getSystemCapabilities } = require('./desktopAgent.cjs')
const {
  cameraSettingsUrl,
  getCameraAccessStatus,
  getMicrophoneAccessStatus,
  microphoneSettingsUrl,
} = require('./mediaPermissions.cjs')
const { clampPetPosition, setPetMouseInteractive } = require('./petWindowManager.cjs')

const TITLE_MAX = 140
const DESCRIPTION_MAX = 500
const PET_CHARACTERS = new Set([
  'miko-collie',
  'nila-guide',
  'kavi-adventurer',
])

function plainObject(value) {
  return value && typeof value === 'object' && !Array.isArray(value)
}

function validText(value, max, required = false) {
  return typeof value === 'string' && value.length <= max && (!required || value.trim().length > 0)
}

function validScreenPoint(value) {
  return plainObject(value) &&
    Number.isFinite(value.x) && Number.isFinite(value.y) &&
    Math.abs(value.x) <= 10_000_000 && Math.abs(value.y) <= 10_000_000
}

function validReminder(payload) {
  return plainObject(payload) &&
    validText(payload.id, 100, true) &&
    validText(payload.title, TITLE_MAX, true) &&
    validText(payload.description ?? '', DESCRIPTION_MAX) &&
    /^\d{4}-\d{2}-\d{2}$/.test(payload.date) &&
    /^([01]\d|2[0-3]):[0-5]\d$/.test(payload.time) &&
    ['none', 'daily', 'weekly', 'monthly'].includes(payload.repeat)
}

function registerIpcHandlers(getWindow, openMainWindow, getPetWindow, getBackgroundRunner = null) {
  let petDragState = null
  let petVoiceRequested = false
  const petWindowFor = (event) => {
    const petWindow = getPetWindow?.()
    if (!petWindow || petWindow.isDestroyed() || event.sender !== petWindow.webContents) return null
    return petWindow
  }

  ipcMain.handle('app:get-version', () => app.getVersion())
  ipcMain.handle('notification:show', (_event, payload) => {
    if (!plainObject(payload) || !validText(payload.title, TITLE_MAX, true) || !validText(payload.body ?? '', DESCRIPTION_MAX)) {
      throw new Error('Invalid notification payload')
    }
    return notificationManager.showNotification(payload)
  })
  ipcMain.handle('notification:schedule', (_event, payload) => {
    if (!validReminder(payload)) throw new Error('Invalid reminder payload')
    return notificationManager.scheduleReminder(payload)
  })
  ipcMain.handle('notification:cancel', (_event, id) => {
    if (!validText(id, 100, true)) throw new Error('Invalid reminder id')
    return notificationManager.cancelReminder(id)
  })
  ipcMain.handle('window:minimize', () => getWindow()?.minimize())
  ipcMain.handle('window:toggle-maximize', () => {
    const window = getWindow()
    if (!window) return
    if (window.isMaximized()) window.unmaximize()
    else window.maximize()
  })
  ipcMain.handle('window:close', () => getWindow()?.close())
  ipcMain.handle('window:reload', (event) => {
    const mainWindow = getWindow?.()
    if (!mainWindow || mainWindow.isDestroyed() || event.sender !== mainWindow.webContents) {
      throw new Error('Invalid reload sender')
    }
    mainWindow.reload()
    return true
  })
  ipcMain.handle('external:open', (event, url) => {
    const mainWindow = getWindow?.()
    if (!mainWindow || mainWindow.isDestroyed() || event.sender !== mainWindow.webContents) {
      throw new Error('Invalid external link sender')
    }
    return openExternalUrl(url, shell)
  })
  ipcMain.handle('desktop-action:execute', (event, action) => {
    const mainWindow = getWindow?.()
    if (!mainWindow || mainWindow.isDestroyed() || event.sender !== mainWindow.webContents) {
      throw new Error('Invalid desktop action sender')
    }
    return executeDesktopAction(action, shell)
  })
  ipcMain.handle('desktop-agent:pick-folder', async (event) => {
    const mainWindow = getWindow?.()
    if (!mainWindow || mainWindow.isDestroyed() || event.sender !== mainWindow.webContents) {
      throw new Error('Invalid folder picker sender')
    }
    const result = await dialog.showOpenDialog(mainWindow, {
      title: 'Authorize Trusted Folder for MAX',
      properties: ['openDirectory'],
    })
    return result.canceled ? null : result.filePaths[0] || null
  })
  ipcMain.handle('desktop-agent:execute-step', (event, step, context = {}) => {
    const mainWindow = getWindow?.()
    if (!mainWindow || mainWindow.isDestroyed() || event.sender !== mainWindow.webContents) {
      throw new Error('Invalid desktop agent sender')
    }
    return executeAgentStep(
      step,
      {
        trustedFolders: Array.isArray(context?.trustedFolders) ? context.trustedFolders : [],
        shellApi: shell,
      },
      (progress) => {
        if (!mainWindow.isDestroyed()) {
          mainWindow.webContents.send('desktop-agent:progress', progress)
        }
      },
    )
  })
  ipcMain.handle('desktop-agent:cancel', (event, runId) => {
    const mainWindow = getWindow?.()
    if (!mainWindow || mainWindow.isDestroyed() || event.sender !== mainWindow.webContents) {
      throw new Error('Invalid cancel sender')
    }
    return cancelAgentRun(String(runId || ''))
  })
  ipcMain.handle('desktop-agent:capabilities', (event) => {
    const mainWindow = getWindow?.()
    if (!mainWindow || mainWindow.isDestroyed() || event.sender !== mainWindow.webContents) {
      throw new Error('Invalid capabilities sender')
    }
    return getSystemCapabilities()
  })
  ipcMain.handle('desktop-agent:discover-apps', async (event, forceRefresh = false) => {
    const mainWindow = getWindow?.()
    if (!mainWindow || mainWindow.isDestroyed() || event.sender !== mainWindow.webContents) {
      throw new Error('Invalid app discovery sender')
    }
    const apps = await discoverWindowsApplications({ forceRefresh: Boolean(forceRefresh) })
    return apps.map(({ id, name, source, launchKind }) => ({ id, name, source, launchKind }))
  })
  ipcMain.handle('desktop-agent:inspect-windows', async (event) => {
    const mainWindow = getWindow?.()
    if (!mainWindow || mainWindow.isDestroyed() || event.sender !== mainWindow.webContents) {
      throw new Error('Invalid window inspection sender')
    }
    return inspectRunningWindows()
  })
  ipcMain.handle('desktop-agent:save-generated-file', async (event, payload) => {
    const mainWindow = getWindow?.()
    if (!mainWindow || mainWindow.isDestroyed() || event.sender !== mainWindow.webContents) {
      throw new Error('Invalid save file sender')
    }
    if (!plainObject(payload) || !validText(payload.filename, 180, true) || typeof payload.base64 !== 'string') {
      throw new Error('Invalid generated file payload')
    }
    const buffer = Buffer.from(payload.base64, 'base64')
    if (!buffer.length || buffer.length > 32 * 1024 * 1024) {
      throw new Error('Generated file size is invalid or exceeds 32 MB.')
    }
    const safeName = path.basename(payload.filename).replace(/[^a-zA-Z0-9._-]/g, '_') || 'max-deliverable.bin'
    let targetPath
    if (payload.trustedPath) {
      targetPath = assertTrustedPath(payload.trustedPath, Array.isArray(payload.trustedFolders) ? payload.trustedFolders : [])
    } else {
      const dialogRes = await dialog.showSaveDialog(mainWindow, {
        title: 'Save Generated Deliverable',
        defaultPath: safeName,
      })
      if (dialogRes.canceled || !dialogRes.filePath) {
        return { saved: false, canceled: true }
      }
      targetPath = dialogRes.filePath
    }
    await fs.promises.mkdir(path.dirname(targetPath), { recursive: true })
    await fs.promises.writeFile(targetPath, buffer)
    const stat = await fs.promises.stat(targetPath)
    if (!stat.isFile() || stat.size !== buffer.length) {
      throw new Error('File save verification failed on disk.')
    }
    return { saved: true, path: targetPath, sizeBytes: stat.size }
  })
  ipcMain.handle('media:get-microphone-access', (event) => {
    const mainWindow = getWindow?.()
    if (!mainWindow || mainWindow.isDestroyed() || event.sender !== mainWindow.webContents) {
      throw new Error('Invalid microphone status sender')
    }
    return getMicrophoneAccessStatus()
  })
  ipcMain.handle('media:open-microphone-settings', (event) => {
    const mainWindow = getWindow?.()
    if (!mainWindow || mainWindow.isDestroyed() || event.sender !== mainWindow.webContents) {
      throw new Error('Invalid microphone settings sender')
    }
    const url = microphoneSettingsUrl()
    if (!url) return false
    return shell.openExternal(url).then(() => true)
  })
  ipcMain.handle('media:get-camera-access', (event) => {
    const mainWindow = getWindow?.()
    if (!mainWindow || mainWindow.isDestroyed() || event.sender !== mainWindow.webContents) {
      throw new Error('Invalid camera status sender')
    }
    return getCameraAccessStatus()
  })
  ipcMain.handle('media:open-camera-settings', (event) => {
    const mainWindow = getWindow?.()
    if (!mainWindow || mainWindow.isDestroyed() || event.sender !== mainWindow.webContents) {
      throw new Error('Invalid camera settings sender')
    }
    const url = cameraSettingsUrl()
    if (!url) return false
    return shell.openExternal(url).then(() => true)
  })
  ipcMain.handle('pet:open-main', (event) => {
    if (!petWindowFor(event)) throw new Error('Invalid pet window')
    return openMainWindow()
  })
  ipcMain.handle('pet:start-voice', (event) => {
    if (!petWindowFor(event)) throw new Error('Invalid pet window')
    petVoiceRequested = true
    openMainWindow()
    const mainWindow = getWindow?.()
    if (!mainWindow || mainWindow.isDestroyed()) throw new Error('Main window unavailable')
    const notify = () => {
      if (!mainWindow.isDestroyed()) mainWindow.webContents.send('pet:voice-requested')
    }
    if (mainWindow.webContents.isLoadingMainFrame()) mainWindow.webContents.once('did-finish-load', notify)
    else notify()
    return true
  })
  ipcMain.handle('pet:consume-voice-request', (event) => {
    const mainWindow = getWindow?.()
    if (!mainWindow || mainWindow.isDestroyed() || event.sender !== mainWindow.webContents) {
      throw new Error('Invalid main window')
    }
    const requested = petVoiceRequested
    petVoiceRequested = false
    return requested
  })
  ipcMain.handle('pet:set-character', (event, character) => {
    const mainWindow = getWindow?.()
    if (!mainWindow || mainWindow.isDestroyed() || event.sender !== mainWindow.webContents || !PET_CHARACTERS.has(character)) {
      throw new Error('Invalid pet character')
    }
    const petWindow = getPetWindow?.()
    if (petWindow && !petWindow.isDestroyed()) {
      petWindow.webContents.send('pet:character-changed', character)
    }
    return true
  })
  ipcMain.handle('pet:set-visible', (event, visible) => {
    const mainWindow = getWindow?.()
    if (!mainWindow || mainWindow.isDestroyed() || event.sender !== mainWindow.webContents || typeof visible !== 'boolean') {
      throw new Error('Invalid pet visibility')
    }
    const petWindow = getPetWindow?.()
    if (petWindow && !petWindow.isDestroyed()) {
      if (visible) petWindow.showInactive()
      else {
        petDragState = null
        petWindow.hide()
      }
    }
    return true
  })
  ipcMain.on('pet:ready', (event, visible) => {
    const petWindow = petWindowFor(event)
    if (!petWindow || typeof visible !== 'boolean') return
    if (visible) petWindow.showInactive()
    else {
      petDragState = null
      petWindow.hide()
    }
  })
  ipcMain.handle('pet:hide', (event) => {
    const petWindow = petWindowFor(event)
    if (!petWindow) throw new Error('Invalid pet window')
    petDragState = null
    petWindow.hide()
    return true
  })
  ipcMain.on('pet:set-mouse-interactive', (event, interactive) => {
    const petWindow = petWindowFor(event)
    if (!petWindow || typeof interactive !== 'boolean') return
    setPetMouseInteractive(petWindow, interactive)
  })
  ipcMain.on('pet:drag-start', (event, cursor) => {
    const petWindow = petWindowFor(event)
    if (!petWindow || !validScreenPoint(cursor)) return
    const bounds = petWindow.getBounds()
    petDragState = {
      senderId: event.sender.id,
      offsetX: cursor.x - bounds.x,
      offsetY: cursor.y - bounds.y,
    }
  })
  ipcMain.on('pet:drag-move', (event, cursor) => {
    const petWindow = petWindowFor(event)
    if (!petWindow || petDragState?.senderId !== event.sender.id || !validScreenPoint(cursor)) return
    const display = screen.getDisplayNearestPoint(cursor)
    const position = clampPetPosition({
      x: cursor.x - petDragState.offsetX,
      y: cursor.y - petDragState.offsetY,
    }, display.workArea)
    petWindow.setPosition(position.x, position.y)
  })
  ipcMain.on('pet:drag-end', (event) => {
    if (petDragState?.senderId === event.sender.id) petDragState = null
  })
  ipcMain.handle('credentials:get-token', () => credentialStore.getAccessToken())
  ipcMain.handle('credentials:set-token', (_event, token) => {
    if (!validText(token, 4096, true) || !/^[A-Za-z0-9._-]+$/.test(token)) throw new Error('Invalid access token')
    return credentialStore.setAccessToken(token)
  })
  ipcMain.handle('credentials:clear-token', () => credentialStore.clearAccessToken())

  ipcMain.handle('background:get-status', (event) => {
    const mainWindow = getWindow?.()
    if (!mainWindow || mainWindow.isDestroyed() || event.sender !== mainWindow.webContents) {
      throw new Error('Invalid background status sender')
    }
    return getBackgroundRunner?.()?.getStatus() || {
      config: { minimizeToTray: true, launchOnStartup: false, globalShortcut: 'Alt+Space' },
      activeCount: 0,
      recoveredCount: 0,
      tasks: [],
      allowedShortcuts: ['Alt+Space'],
    }
  })
  ipcMain.handle('background:update-config', (event, partialConfig) => {
    const mainWindow = getWindow?.()
    if (!mainWindow || mainWindow.isDestroyed() || event.sender !== mainWindow.webContents) {
      throw new Error('Invalid background config sender')
    }
    const runner = getBackgroundRunner?.()
    if (!runner) throw new Error('Background runner is unavailable')
    return runner.updateConfig(plainObject(partialConfig) ? partialConfig : {})
  })
  ipcMain.handle('background:register-task', (event, payload) => {
    const mainWindow = getWindow?.()
    if (!mainWindow || mainWindow.isDestroyed() || event.sender !== mainWindow.webContents) {
      throw new Error('Invalid background task sender')
    }
    const runner = getBackgroundRunner?.()
    if (!runner) throw new Error('Background runner is unavailable')
    const taskInfo = runner.registerTask(plainObject(payload) ? payload : {})
    return { id: taskInfo.id }
  })
  ipcMain.handle('background:update-task', (event, id, patch) => {
    const mainWindow = getWindow?.()
    if (!mainWindow || mainWindow.isDestroyed() || event.sender !== mainWindow.webContents) {
      throw new Error('Invalid background task sender')
    }
    const runner = getBackgroundRunner?.()
    if (!runner) return null
    return runner.updateTask(String(id || ''), plainObject(patch) ? patch : {})
  })
  ipcMain.handle('background:cancel-task', (event, id) => {
    const mainWindow = getWindow?.()
    if (!mainWindow || mainWindow.isDestroyed() || event.sender !== mainWindow.webContents) {
      throw new Error('Invalid background task sender')
    }
    const runner = getBackgroundRunner?.()
    return Boolean(runner?.cancelTask(String(id || '')))
  })
  ipcMain.handle('background:clear-completed', (event) => {
    const mainWindow = getWindow?.()
    if (!mainWindow || mainWindow.isDestroyed() || event.sender !== mainWindow.webContents) {
      throw new Error('Invalid background clear sender')
    }
    return getBackgroundRunner?.()?.clearCompletedTasks() || null
  })
}

module.exports = { PET_CHARACTERS, registerIpcHandlers, validReminder, validScreenPoint }
