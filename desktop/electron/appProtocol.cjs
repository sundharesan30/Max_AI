const { net, protocol } = require('electron')
const path = require('node:path')
const { pathToFileURL } = require('node:url')

const APP_SCHEME = 'mymate'
const APP_ORIGIN = 'mymate://app'

function registerAppScheme() {
  protocol.registerSchemesAsPrivileged([{
    scheme: APP_SCHEME,
    privileges: {
      standard: true,
      secure: true,
      supportFetchAPI: true,
      corsEnabled: true,
    },
  }])
}

function resolveAppPath(pathname) {
  const root = path.resolve(__dirname, '..', 'dist')
  const relative = decodeURIComponent(pathname).replace(/^\/+/, '') || 'index.html'
  const resolved = path.resolve(root, relative)
  if (resolved !== root && !resolved.startsWith(`${root}${path.sep}`)) return null
  return resolved
}

function registerAppProtocol() {
  return protocol.handle(APP_SCHEME, async (request) => {
    try {
      const url = new URL(request.url)
      const filePath = url.host === 'app' ? resolveAppPath(url.pathname) : null
      if (!filePath) return new Response('Not found', { status: 404 })
      return await net.fetch(pathToFileURL(filePath).toString())
    } catch {
      return new Response('Not found', { status: 404 })
    }
  })
}

module.exports = { APP_ORIGIN, registerAppScheme, registerAppProtocol, resolveAppPath }
