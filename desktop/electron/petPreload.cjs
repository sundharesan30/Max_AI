const { contextBridge, ipcRenderer } = require('electron')

contextBridge.exposeInMainWorld('mymatePet', Object.freeze({
  openMainWindow: () => ipcRenderer.invoke('pet:open-main'),
  startVoice: () => ipcRenderer.invoke('pet:start-voice'),
  ready: (visible) => ipcRenderer.send('pet:ready', visible),
  hide: () => ipcRenderer.invoke('pet:hide'),
  startDrag: (point) => ipcRenderer.send('pet:drag-start', point),
  moveDrag: (point) => ipcRenderer.send('pet:drag-move', point),
  endDrag: () => ipcRenderer.send('pet:drag-end'),
  setMouseInteractive: (interactive) => ipcRenderer.send('pet:set-mouse-interactive', interactive),
  onCharacterChanged: (callback) => {
    if (typeof callback !== 'function') return () => {}
    const listener = (_event, character) => callback(character)
    ipcRenderer.on('pet:character-changed', listener)
    return () => ipcRenderer.removeListener('pet:character-changed', listener)
  },
  onCloseRequested: (callback) => {
    if (typeof callback !== 'function') return () => {}
    const listener = () => callback()
    ipcRenderer.on('pet:close-requested', listener)
    return () => ipcRenderer.removeListener('pet:close-requested', listener)
  },
}))
