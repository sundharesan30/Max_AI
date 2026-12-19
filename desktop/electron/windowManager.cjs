const { BrowserWindow, nativeImage } = require('electron')
const fs = require('node:fs')
const path = require('node:path')
const { APP_ORIGIN } = require('./appProtocol.cjs')

function resolveAppIcon() {
  const candidates = process.platform === 'win32'
    ? [
      path.join(__dirname, 'assets', 'icon.ico'),
      path.join(__dirname, 'assets', 'icon.png'),
      path.join(__dirname, '..', 'build', 'icon.ico'),
    ]
    : [
      path.join(__dirname, 'assets', 'icon.png'),
      path.join(__dirname, '..', 'build', 'icon.png'),
    ]
  for (const candidate of candidates) {
    if (fs.existsSync(candidate)) {
      const img = nativeImage.createFromPath(candidate)
      if (img && !img.isEmpty()) return candidate
    }
  }
  return undefined
}

function createSplashWindow() {
  const icon = resolveAppIcon()
  const splash = new BrowserWindow({
    width: 440,
    height: 270,
    frame: false,
    transparent: false,
    resizable: false,
    movable: true,
    center: true,
    show: true,
    alwaysOnTop: true,
    title: 'MAX',
    backgroundColor: '#000000',
    ...(icon ? { icon } : {}),
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  })
  splash.loadFile(path.join(__dirname, 'splash.html')).catch(() => {})
  return splash
}

function createMainWindow({ onReady, startHidden = false } = {}) {
  const isDevelopment = !require('electron').app.isPackaged
  const preloadPath = path.join(__dirname, 'preload.cjs')
  const icon = resolveAppIcon()
  const window = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 820,
    minHeight: 620,
    show: true,
    title: 'MAX',
    backgroundColor: '#000000',
    ...(icon ? { icon } : {}),
    webPreferences: {
      preload: preloadPath,
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  })

  const appUrl = isDevelopment
    ? 'http://127.0.0.1:5180'
    : `${APP_ORIGIN}/index.html`

  const windowRef = window
  if (startHidden && typeof windowRef.hide === 'function') {
    windowRef.hide()
  }

  let revealed = false
  const revealWindow = () => {
    if (revealed || window.isDestroyed()) return
    revealed = true
    if (!startHidden) {
      window.show()
      window.focus()
    }
    onReady?.()
  }

  const failsafeTimer = setTimeout(revealWindow, 5000)
  failsafeTimer.unref?.()

  const loadRenderer = (attempt = 0) => {
    window.loadURL(appUrl).catch((error) => {
      if (isDevelopment && attempt < 4 && !window.isDestroyed()) {
        setTimeout(() => loadRenderer(attempt + 1), 500)
        return
      }
      console.error(`MAX renderer failed to load: ${error.message}`)
      revealWindow()
    })
  }
  loadRenderer()
  window.webContents.once('did-finish-load', () => {
    clearTimeout(failsafeTimer)
    setTimeout(revealWindow, 220)
  })
  window.on('closed', () => {
    clearTimeout(failsafeTimer)
    onReady?.()
  })

  window.webContents.on('render-process-gone', (_event, details) => {
    console.error('MAX renderer process gone:', details)
    if (details.reason !== 'clean-exit' && !window.isDestroyed()) {
      console.log('Reloading renderer due to crash recovery...')
      window.reload()
    }
  })

  window.webContents.on('before-input-event', (event, input) => {
    const isSafeReloadShortcut = input.type === 'keyDown' && (
      ((input.control || input.meta) && !input.shift && !input.alt && String(input.key || '').toLowerCase() === 'r')
      || (!input.shift && !input.alt && !input.control && !input.meta && input.key === 'F5')
    )
    if (isSafeReloadShortcut) {
      event.preventDefault()
      if (!window.isDestroyed()) {
        window.webContents.send('app:safe-refresh-requested')
      }
    }
  })

  window.webContents.on('will-navigate', (event, targetUrl) => {
    try {
      const allowed = new URL(targetUrl).origin === new URL(appUrl).origin
      if (!allowed) event.preventDefault()
    } catch {
      event.preventDefault()
    }
  })

  return window
}

module.exports = { createMainWindow, createSplashWindow, resolveAppIcon }
