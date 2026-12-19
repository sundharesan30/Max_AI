const path = require('path')
const { app, globalShortcut, shell } = require('electron')
const { registerAppProtocol, registerAppScheme } = require('./appProtocol.cjs')
const { openExternalUrl } = require('./externalLinks.cjs')
const { registerIpcHandlers } = require('./ipcHandlers.cjs')
const { createPetWindow } = require('./petWindowManager.cjs')
const { installMediaPermissions } = require('./mediaPermissions.cjs')
const { installContentSecurityPolicy } = require('./securityPolicy.cjs')
const { createMainWindow, createSplashWindow } = require('./windowManager.cjs')
const { createTrayManager } = require('./trayManager.cjs')
const { createBackgroundRunner, isWithinQuietHours } = require('./backgroundRunner.cjs')
const notificationManager = require('./notificationManager.cjs')

let mainWindow
let splashWindow
let petWindow
let trayManager
let backgroundRunner
let isQuitting = false

// Development sessions can be left behind after a terminal is interrupted.
// Isolate Chromium's transient cache and use software rendering so a stale
// Electron process cannot make the next MyMate launch fail in the GPU process.
if (!app.isPackaged) {
  app.disableHardwareAcceleration()
  app.commandLine.appendSwitch('in-process-gpu')
  app.commandLine.appendSwitch('disable-gpu')
  app.commandLine.appendSwitch('disable-gpu-compositing')
  app.commandLine.appendSwitch('disable-gpu-shader-disk-cache')
  app.commandLine.appendSwitch('disable-features', 'NetworkServiceSandbox')
  const developmentDataPath = path.join(app.getPath('temp'), 'mymate-ai-dev-v2')
  app.setPath('userData', developmentDataPath)
  app.setPath('sessionData', developmentDataPath)
}

function applyAutostartSetting(enabled) {
  if (typeof app.setLoginItemSettings !== 'function') return
  if (process.platform === 'win32' || process.platform === 'darwin') {
    try {
      app.setLoginItemSettings({
        openAtLogin: Boolean(enabled),
        args: ['--mymate-autostart'],
      })
    } catch {
      // Ignore login-item permission errors in sandboxed dev launches
    }
  }
}

function registerSummonShortcut(shortcut) {
  try {
    globalShortcut.unregisterAll()
    return globalShortcut.register(shortcut, () => {
      sendMainCommand('tray:focus-composer')
    })
  } catch {
    return false
  }
}

function ensureMainWindow({ startHidden = false } = {}) {
  if (mainWindow && !mainWindow.isDestroyed()) return mainWindow
  const closeSplash = () => {
    if (splashWindow && !splashWindow.isDestroyed()) {
      splashWindow.destroy()
    }
    splashWindow = null
  }
  const createdWindow = createMainWindow({ onReady: closeSplash, startHidden })
  mainWindow = createdWindow
  createdWindow.on('close', (event) => {
    if (isQuitting) return
    const cfg = backgroundRunner?.getStatus?.().config
    if (cfg?.minimizeToTray !== false) {
      event.preventDefault()
      createdWindow.hide()
    }
  })
  createdWindow.on('closed', () => {
    if (mainWindow === createdWindow) mainWindow = null
  })
  return createdWindow
}

function showMainWindow() {
  const window = ensureMainWindow()
  if (window.isMinimized()) window.restore()
  if (window.webContents.isLoadingMainFrame()) {
    window.once('ready-to-show', () => {
      if (!window.isDestroyed()) {
        window.show()
        window.focus()
      }
    })
  } else {
    window.show()
    window.focus()
  }
  return true
}

function sendMainCommand(channel) {
  showMainWindow()
  if (!mainWindow || mainWindow.isDestroyed()) return
  const emit = () => {
    if (!mainWindow.isDestroyed()) mainWindow.webContents.send(channel)
  }
  if (mainWindow.webContents.isLoadingMainFrame()) {
    mainWindow.webContents.once('did-finish-load', emit)
  } else {
    emit()
  }
}

const gotSingleInstanceLock = typeof app.requestSingleInstanceLock === 'function'
  ? app.requestSingleInstanceLock()
  : true

if (!gotSingleInstanceLock) {
  app.quit()
} else {
  app.on('second-instance', () => {
    showMainWindow()
  })
}

registerAppScheme()

app.whenReady().then(async () => {
  if (!gotSingleInstanceLock) return
  await registerAppProtocol()
  installContentSecurityPolicy()
  installMediaPermissions()

  backgroundRunner = createBackgroundRunner({
    stateDir: app.getPath('userData'),
    notify: (payload) => {
      // Scheduled work respects user quiet hours. Explicit reminder timers still
      // arrive as configured by the user and are handled by notificationManager.
      if (isWithinQuietHours(new Date(), backgroundRunner?.getStatus?.().config || {})) return { shown: false, reason: 'quiet-hours' }
      return notificationManager.showNotification(payload)
    },
    onStateChange: (status) => {
      trayManager?.refreshMenu()
      if (mainWindow && !mainWindow.isDestroyed()) {
        mainWindow.webContents.send('background:status-changed', status)
      }
    },
    applyAutostart: applyAutostartSetting,
    applyShortcut: registerSummonShortcut,
  })

  trayManager = createTrayManager({
    onOpenWindow: () => showMainWindow(),
    onNewChat: () => sendMainCommand('tray:new-chat-requested'),
    onVoiceSummon: () => sendMainCommand('tray:voice-requested'),
    onQuitApp: () => {
      isQuitting = true
      app.quit()
    },
    getTaskCount: () => backgroundRunner?.getStatus?.().activeCount || 0,
  })

  registerIpcHandlers(
    () => mainWindow,
    showMainWindow,
    () => petWindow,
    () => backgroundRunner,
  )

  backgroundRunner.load()
  trayManager.init()

  const startInTray = process.argv.includes('--mymate-autostart')
  if (!startInTray) {
    splashWindow = createSplashWindow()
  }
  ensureMainWindow({ startHidden: startInTray })
  petWindow = createPetWindow(showMainWindow)
  petWindow.on('closed', () => { petWindow = null })

  app.on('activate', () => {
    showMainWindow()
  })
})

app.on('before-quit', () => {
  isQuitting = true
  if (splashWindow && !splashWindow.isDestroyed()) splashWindow.destroy()
  splashWindow = null
  backgroundRunner?.shutdown()
  trayManager?.destroy()
})

app.on('will-quit', () => {
  globalShortcut.unregisterAll()
})

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    const cfg = backgroundRunner?.getStatus?.().config
    if (!cfg?.minimizeToTray || isQuitting) app.quit()
  }
})

app.on('web-contents-created', (_event, contents) => {
  contents.setWindowOpenHandler(({ url }) => {
    void openExternalUrl(url, shell).catch(() => {})
    return { action: 'deny' }
  })
})

app.on('child-process-gone', (_event, details) => {
  console.error('Electron child process gone:', details)
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send('desktop:runtime-warning', {
      source: details?.type || 'utility',
      reason: details?.reason || 'crashed',
      message: 'A background desktop helper restarted automatically. Refresh if a panel looks stale.',
    })
  }
})

app.on('render-process-gone', (_event, webContents, details) => {
  console.error('Electron renderer process gone:', details)
  if (mainWindow && !mainWindow.isDestroyed() && webContents === mainWindow.webContents && details?.reason !== 'clean-exit') {
    mainWindow.reload()
  }
})

process.on('uncaughtException', (error) => {
  console.error('Uncaught exception in Electron main:', error)
})

process.on('unhandledRejection', (reason) => {
  console.error('Unhandled rejection in Electron main:', reason)
})
