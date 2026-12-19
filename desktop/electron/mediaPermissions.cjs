const { app, session, systemPreferences } = require('electron')

function isTrustedAppUrl(value, isPackaged) {
  try {
    const url = new URL(value)
    if (isPackaged) return url.protocol === 'mymate:' && url.hostname === 'app'
    return url.protocol === 'http:' && url.hostname === '127.0.0.1' && url.port === '5180'
  } catch {
    return false
  }
}

function isAudioOnlyRequest(permission, details, isPackaged, fallbackUrl = '') {
  if (!isTrustedMediaRequest(permission, details, isPackaged, fallbackUrl)) return false
  const mediaTypes = details?.mediaTypes
  return Array.isArray(mediaTypes)
    ? mediaTypes.length > 0 && mediaTypes.every((type) => type === 'audio')
    : details?.mediaType === 'audio'
}

function isTrustedMediaRequest(permission, details, isPackaged, fallbackUrl = '') {
  if (permission !== 'media') return false
  const mediaTypes = Array.isArray(details?.mediaTypes)
    ? details.mediaTypes
    : details?.mediaType
      ? [details.mediaType]
      : []
  const supportedMedia = mediaTypes.length > 0
    && mediaTypes.every((type) => type === 'audio' || type === 'video')
  const requestUrl = details?.requestingUrl || details?.securityOrigin || fallbackUrl
  return supportedMedia && isTrustedAppUrl(requestUrl, isPackaged)
}

function installMediaPermissions() {
  const isPackaged = app.isPackaged
  session.defaultSession.setPermissionCheckHandler((webContents, permission, requestingOrigin, details) => (
    Boolean(webContents) &&
    details?.isMainFrame !== false &&
    isTrustedMediaRequest(permission, details, isPackaged, requestingOrigin || webContents.getURL())
  ))
  session.defaultSession.setPermissionRequestHandler((webContents, permission, callback, details) => {
    const allowed = isTrustedMediaRequest(permission, details, isPackaged, webContents.getURL())
    callback(allowed)
  })
}

function getMicrophoneAccessStatus() {
  if (!['win32', 'darwin'].includes(process.platform)) return 'unknown'
  try {
    return systemPreferences.getMediaAccessStatus('microphone')
  } catch {
    return 'unknown'
  }
}

function getCameraAccessStatus() {
  if (!['win32', 'darwin'].includes(process.platform)) return 'unknown'
  try {
    return systemPreferences.getMediaAccessStatus('camera')
  } catch {
    return 'unknown'
  }
}

function microphoneSettingsUrl(platform = process.platform) {
  return platform === 'win32' ? 'ms-settings:privacy-microphone' : null
}

function cameraSettingsUrl(platform = process.platform) {
  return platform === 'win32' ? 'ms-settings:privacy-webcam' : null
}

module.exports = {
  cameraSettingsUrl,
  getCameraAccessStatus,
  getMicrophoneAccessStatus,
  installMediaPermissions,
  isAudioOnlyRequest,
  isTrustedMediaRequest,
  isTrustedAppUrl,
  microphoneSettingsUrl,
}
