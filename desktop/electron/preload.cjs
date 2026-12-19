const { contextBridge, ipcRenderer } = require('electron')

contextBridge.exposeInMainWorld('mymateDesktop', Object.freeze({
  getAppVersion: () => ipcRenderer.invoke('app:get-version'),
  showNotification: (payload) => ipcRenderer.invoke('notification:show', payload),
  scheduleReminder: (payload) => ipcRenderer.invoke('notification:schedule', payload),
  cancelReminder: (id) => ipcRenderer.invoke('notification:cancel', id),
  minimizeWindow: () => ipcRenderer.invoke('window:minimize'),
  toggleMaximizeWindow: () => ipcRenderer.invoke('window:toggle-maximize'),
  closeWindow: () => ipcRenderer.invoke('window:close'),
  reloadWindow: () => ipcRenderer.invoke('window:reload'),
  onSafeRefreshRequested: (callback) => {
    if (typeof callback !== 'function') return () => {}
    const listener = () => callback()
    ipcRenderer.on('app:safe-refresh-requested', listener)
    return () => ipcRenderer.removeListener('app:safe-refresh-requested', listener)
  },
  openExternalLink: (url) => ipcRenderer.invoke('external:open', url),
  executeApprovedAction: (action) => ipcRenderer.invoke('desktop-action:execute', action),
  pickTrustedFolder: () => ipcRenderer.invoke('desktop-agent:pick-folder'),
  executeAgentStep: (step, context) => ipcRenderer.invoke('desktop-agent:execute-step', step, context),
  cancelAgentTask: (runId) => ipcRenderer.invoke('desktop-agent:cancel', runId),
  getSystemCapabilities: () => ipcRenderer.invoke('desktop-agent:capabilities'),
  discoverInstalledApps: (forceRefresh = false) => ipcRenderer.invoke('desktop-agent:discover-apps', Boolean(forceRefresh)),
  inspectVisibleWindows: () => ipcRenderer.invoke('desktop-agent:inspect-windows'),
  saveGeneratedFile: (payload) => ipcRenderer.invoke('desktop-agent:save-generated-file', payload),
  onRuntimeWarning: (callback) => {
    if (typeof callback !== 'function') return () => {}
    const listener = (_event, payload) => callback(payload)
    ipcRenderer.on('desktop:runtime-warning', listener)
    return () => ipcRenderer.removeListener('desktop:runtime-warning', listener)
  },
  onAgentProgress: (callback) => {
    if (typeof callback !== 'function') return () => {}
    const listener = (_event, payload) => callback(payload)
    ipcRenderer.on('desktop-agent:progress', listener)
    return () => ipcRenderer.removeListener('desktop-agent:progress', listener)
  },
  getMicrophoneAccess: () => ipcRenderer.invoke('media:get-microphone-access'),
  openMicrophoneSettings: () => ipcRenderer.invoke('media:open-microphone-settings'),
  getCameraAccess: () => ipcRenderer.invoke('media:get-camera-access'),
  openCameraSettings: () => ipcRenderer.invoke('media:open-camera-settings'),
  setPetCharacter: (character) => ipcRenderer.invoke('pet:set-character', character),
  setPetVisible: (visible) => ipcRenderer.invoke('pet:set-visible', visible),
  consumePetVoiceRequest: () => ipcRenderer.invoke('pet:consume-voice-request'),
  onPetVoiceRequested: (callback) => {
    if (typeof callback !== 'function') return () => {}
    const listener = () => callback()
    ipcRenderer.on('pet:voice-requested', listener)
    return () => ipcRenderer.removeListener('pet:voice-requested', listener)
  },
  getAccessToken: () => ipcRenderer.invoke('credentials:get-token'),
  setAccessToken: (token) => ipcRenderer.invoke('credentials:set-token', token),
  clearAccessToken: () => ipcRenderer.invoke('credentials:clear-token'),
  getBackgroundStatus: () => ipcRenderer.invoke('background:get-status'),
  updateBackgroundConfig: (config) => ipcRenderer.invoke('background:update-config', config),
  registerBackgroundTask: (payload) => ipcRenderer.invoke('background:register-task', payload),
  updateBackgroundTask: (id, patch) => ipcRenderer.invoke('background:update-task', id, patch),
  cancelBackgroundTask: (id) => ipcRenderer.invoke('background:cancel-task', id),
  clearCompletedBackgroundTasks: () => ipcRenderer.invoke('background:clear-completed'),
  onBackgroundStatusChanged: (callback) => {
    if (typeof callback !== 'function') return () => {}
    const listener = (_event, payload) => callback(payload)
    ipcRenderer.on('background:status-changed', listener)
    return () => ipcRenderer.removeListener('background:status-changed', listener)
  },
  onTrayNewChatRequested: (callback) => {
    if (typeof callback !== 'function') return () => {}
    const listener = () => callback()
    ipcRenderer.on('tray:new-chat-requested', listener)
    return () => ipcRenderer.removeListener('tray:new-chat-requested', listener)
  },
  onTrayVoiceRequested: (callback) => {
    if (typeof callback !== 'function') return () => {}
    const listener = () => callback()
    ipcRenderer.on('tray:voice-requested', listener)
    return () => ipcRenderer.removeListener('tray:voice-requested', listener)
  },
  onTrayFocusComposer: (callback) => {
    if (typeof callback !== 'function') return () => {}
    const listener = () => callback()
    ipcRenderer.on('tray:focus-composer', listener)
    return () => ipcRenderer.removeListener('tray:focus-composer', listener)
  },
}))
