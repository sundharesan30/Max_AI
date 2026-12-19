const { app, session } = require('electron')

function apiOrigin() {
  const configured = process.env.MYMATE_API_ORIGIN || 'http://127.0.0.1:5000'
  try {
    const parsed = new URL(configured)
    if (!['http:', 'https:'].includes(parsed.protocol)) throw new Error('Unsupported API protocol')
    return parsed.origin
  } catch {
    return 'http://127.0.0.1:5000'
  }
}

function buildContentSecurityPolicy({ isPackaged, allowedApiOrigin }) {
  const developmentConnections = isPackaged
    ? ''
    : ' http://127.0.0.1:5180 ws://127.0.0.1:5180'
  const scriptSource = isPackaged
    ? "script-src 'self'"
    : "script-src 'self' 'unsafe-inline'"

  return [
    "default-src 'self'",
    scriptSource,
    "style-src 'self' 'unsafe-inline'",
    `img-src 'self' data: https://upload.wikimedia.org https://thumb.wikimedia.org blob: ${allowedApiOrigin}`,
    "media-src 'self' data: blob:",
    `connect-src 'self' ${allowedApiOrigin}${developmentConnections}`,
    "font-src 'self'",
    "object-src 'none'",
    "base-uri 'none'",
    "frame-ancestors 'none'",
    "form-action 'self'",
  ].join('; ')
}

function installContentSecurityPolicy() {
  const policy = buildContentSecurityPolicy({
    isPackaged: app.isPackaged,
    allowedApiOrigin: apiOrigin(),
  })

  session.defaultSession.webRequest.onHeadersReceived(
    { urls: ['http://127.0.0.1:*/*', 'http://localhost:*/*', 'https://*/*', 'mymate://*/*'] },
    (details, callback) => {
      if (details.resourceType !== 'mainFrame' && details.resourceType !== 'subFrame') {
        callback({ cancel: false })
        return
      }
      callback({
        responseHeaders: {
          ...(details.responseHeaders || {}),
          'Content-Security-Policy': [policy],
        },
      })
    },
  )
}

module.exports = { buildContentSecurityPolicy, installContentSecurityPolicy }
