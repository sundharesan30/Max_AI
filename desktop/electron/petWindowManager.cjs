const { app, BrowserWindow, Menu, screen } = require('electron')
const fs = require('node:fs')
const path = require('node:path')
const { APP_ORIGIN } = require('./appProtocol.cjs')

const PET_WIDTH = 72
const PET_HEIGHT = 114
const PET_MARGIN = 8

function petPosition(workArea) {
  return {
    x: Math.round(workArea.x + workArea.width - PET_WIDTH - 18),
    y: Math.round(workArea.y + workArea.height - PET_HEIGHT - 18),
  }
}

function clampPetPosition(position, workArea) {
  const minimumX = Math.round(workArea.x + PET_MARGIN)
  const minimumY = Math.round(workArea.y + PET_MARGIN)
  const maximumX = Math.max(minimumX, Math.round(workArea.x + workArea.width - PET_WIDTH - PET_MARGIN))
  const maximumY = Math.max(minimumY, Math.round(workArea.y + workArea.height - PET_HEIGHT - PET_MARGIN))
  return {
    x: Math.min(maximumX, Math.max(minimumX, Math.round(position.x))),
    y: Math.min(maximumY, Math.max(minimumY, Math.round(position.y))),
  }
}

function parsePetPosition(serialized) {
  try {
    const value = typeof serialized === 'string' ? JSON.parse(serialized) : serialized
    if (!value || !Number.isFinite(value.x) || !Number.isFinite(value.y)) return null
    return { x: Math.round(value.x), y: Math.round(value.y) }
  } catch {
    return null
  }
}

function petPositionFile() {
  return path.join(app.getPath('userData'), 'pet-position.json')
}

function readPetPosition() {
  try {
    return parsePetPosition(fs.readFileSync(petPositionFile(), 'utf8'))
  } catch {
    return null
  }
}

function writePetPosition(position) {
  try {
    fs.writeFileSync(petPositionFile(), JSON.stringify({ version: 1, ...position }), 'utf8')
  } catch {
    // Position persistence must never prevent the pet or main application from opening.
  }
}

function petContextMenuTemplate({ openMainWindow, moveToLowerRight, closePet }) {
  return [
    { label: 'Open MAX', click: openMainWindow },
    { type: 'separator' },
    { label: 'Move to lower-right corner', click: moveToLowerRight },
    { label: 'Always on top', type: 'checkbox', checked: true, enabled: false },
    { type: 'separator' },
    { label: 'Close pet', click: closePet },
  ]
}

function setPetMouseInteractive(window, interactive) {
  if (!window || window.isDestroyed?.() || typeof interactive !== 'boolean') return false
  if (interactive) window.setIgnoreMouseEvents(false)
  else window.setIgnoreMouseEvents(true, { forward: true })
  return true
}

function createPetWindow(openMainWindow) {
  const preloadPath = path.join(__dirname, 'petPreload.cjs')
  const savedPosition = readPetPosition()
  const referencePoint = savedPosition
    ? { x: savedPosition.x + Math.round(PET_WIDTH / 2), y: savedPosition.y + Math.round(PET_HEIGHT / 2) }
    : screen.getCursorScreenPoint()
  const display = screen.getDisplayNearestPoint(referencePoint)
  const position = savedPosition
    ? clampPetPosition(savedPosition, display.workArea)
    : petPosition(display.workArea)
  const window = new BrowserWindow({
    width: PET_WIDTH,
    height: PET_HEIGHT,
    x: position.x,
    y: position.y,
    minWidth: PET_WIDTH,
    minHeight: PET_HEIGHT,
    maxWidth: PET_WIDTH,
    maxHeight: PET_HEIGHT,
    frame: false,
    transparent: true,
    backgroundColor: '#00000000',
    hasShadow: false,
    resizable: false,
    maximizable: false,
    minimizable: false,
    fullscreenable: false,
    alwaysOnTop: true,
    skipTaskbar: true,
    show: false,
    title: 'MAX Pet',
    webPreferences: {
      preload: preloadPath,
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  })

  window.setAlwaysOnTop(true, 'floating')
  window.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true })
  setPetMouseInteractive(window, false)

  let saveTimer
  const saveCurrentPosition = () => {
    if (window.isDestroyed()) return
    const bounds = window.getBounds()
    writePetPosition({ x: bounds.x, y: bounds.y })
  }
  const schedulePositionSave = () => {
    clearTimeout(saveTimer)
    saveTimer = setTimeout(saveCurrentPosition, 250)
    saveTimer.unref?.()
  }

  window.on('move', schedulePositionSave)
  window.on('close', () => {
    clearTimeout(saveTimer)
    saveCurrentPosition()
  })

  const petUrl = app.isPackaged
    ? `${APP_ORIGIN}/pet.html`
    : 'http://127.0.0.1:5180/pet.html'

  window.loadURL(petUrl)
  window.webContents.on('will-navigate', (event, targetUrl) => {
    try {
      if (new URL(targetUrl).origin !== new URL(petUrl).origin) event.preventDefault()
    } catch {
      event.preventDefault()
    }
  })
  window.webContents.on('context-menu', () => {
    const moveToLowerRight = () => {
      const bounds = window.getBounds()
      const currentDisplay = screen.getDisplayNearestPoint({
        x: bounds.x + Math.round(bounds.width / 2),
        y: bounds.y + Math.round(bounds.height / 2),
      })
      const resetPosition = petPosition(currentDisplay.workArea)
      window.setPosition(resetPosition.x, resetPosition.y)
      saveCurrentPosition()
    }
    const closePet = () => {
      if (!window.isDestroyed()) window.webContents.send('pet:close-requested')
    }
    Menu.buildFromTemplate(petContextMenuTemplate({ openMainWindow, moveToLowerRight, closePet })).popup({ window })
  })

  return window
}

module.exports = {
  PET_HEIGHT,
  PET_WIDTH,
  clampPetPosition,
  createPetWindow,
  parsePetPosition,
  petContextMenuTemplate,
  petPosition,
  setPetMouseInteractive,
}
