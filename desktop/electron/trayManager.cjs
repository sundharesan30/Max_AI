const fs = require('node:fs')
const path = require('node:path')
const { Menu, Tray, nativeImage } = require('electron')

// Load crisp pre-rendered red-'M' MAX tray icon, or synthesize a pure-black + #E50914 'M' fallback bitmap.
function createTrayIconImage() {
  const assetCandidates = [
    path.join(__dirname, 'assets', 'tray-icon.png'),
    path.join(__dirname, 'assets', 'icon.png'),
  ]
  for (const candidate of assetCandidates) {
    try {
      if (fs.existsSync(candidate)) {
        const img = nativeImage.createFromPath(candidate)
        if (img && !img.isEmpty()) {
          return img.resize({ width: 16, height: 16, quality: 'best' })
        }
      }
    } catch {
      // Fall back cleanly to inline pixel bitmap below.
    }
  }

  const width = 16
  const height = 16
  const buf = Buffer.alloc(width * height * 4)

  const setPx = (x, y, r, g, b, a = 255) => {
    if (x < 0 || x >= width || y < 0 || y >= height) return
    const idx = (y * width + x) * 4
    buf[idx] = r
    buf[idx + 1] = g
    buf[idx + 2] = b
    buf[idx + 3] = a
  }

  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const corner = (x === 0 || x === width - 1) && (y === 0 || y === height - 1)
      if (!corner) setPx(x, y, 0, 0, 0, 255)
      if (x === 1 || x === width - 2 || y === 1 || y === height - 2) {
        if (!corner) setPx(x, y, 64, 10, 14, 255)
      }
    }
  }

  // Folded crimson '#E50914' 'M' glyph centered inside 16x16 icon
  for (let y = 4; y <= 11; y += 1) {
    setPx(4, y, 229, 9, 20, 255)
    setPx(11, y, 229, 9, 20, 255)
  }
  const brightLeftDiag = [
    [5, 5], [5, 6], [6, 6], [6, 7], [7, 7], [7, 8],
  ]
  for (const [x, y] of brightLeftDiag) {
    setPx(x, y, 229, 9, 20, 255)
  }
  const shadedRightDiag = [
    [8, 7], [8, 8], [9, 6], [9, 7], [10, 5], [10, 6],
  ]
  for (const [x, y] of shadedRightDiag) {
    setPx(x, y, 162, 6, 14, 255)
  }

  return nativeImage.createFromBuffer(buf, { width, height })
}

function createTrayManager({
  onOpenWindow,
  onNewChat,
  onVoiceSummon,
  onQuitApp,
  getTaskCount = () => 0,
}) {
  let tray = null

  const buildMenu = () => {
    const runningCount = getTaskCount()
    return Menu.buildFromTemplate([
      {
        label: runningCount > 0
          ? `MAX (${runningCount} background task${runningCount === 1 ? '' : 's'} active)`
          : 'MAX — Personal Assistant',
        enabled: false,
      },
      { type: 'separator' },
      { label: 'Open MAX', click: () => onOpenWindow?.() },
      { label: 'New Conversation', click: () => onNewChat?.() },
      { label: 'Voice Summon', click: () => onVoiceSummon?.() },
      { type: 'separator' },
      { label: 'Quit MAX', click: () => onQuitApp?.() },
    ])
  }

  const refreshMenu = () => {
    if (!tray || tray.isDestroyed()) return
    tray.setContextMenu(buildMenu())
    const runningCount = getTaskCount()
    tray.setToolTip(runningCount > 0 ? `MAX (${runningCount} running)` : 'MAX')
  }

  const init = () => {
    if (tray && !tray.isDestroyed()) return tray
    const icon = createTrayIconImage()
    tray = new Tray(icon)
    tray.setToolTip('MAX')
    tray.setContextMenu(buildMenu())
    tray.on('click', () => onOpenWindow?.())
    tray.on('double-click', () => onOpenWindow?.())
    return tray
  }

  const destroy = () => {
    if (tray && !tray.isDestroyed()) {
      tray.destroy()
    }
    tray = null
  }

  return { init, refreshMenu, destroy }
}

module.exports = { createTrayIconImage, createTrayManager }
