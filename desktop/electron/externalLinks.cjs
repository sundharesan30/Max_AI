const { isIP } = require('node:net')

const MAX_EXTERNAL_URL_LENGTH = 2048
const blockedHostSuffixes = ['.local', '.localhost', '.internal', '.home', '.lan']

function validatedExternalUrl(value) {
  if (typeof value !== 'string' || !value.trim() || value.length > MAX_EXTERNAL_URL_LENGTH) return null
  try {
    const parsed = new URL(value)
    const hostname = parsed.hostname.toLowerCase().replace(/\.$/, '')
    if (parsed.protocol !== 'https:' || parsed.username || parsed.password || !hostname) return null
    if (hostname === 'localhost' || hostname === 'localhost.localdomain') return null
    if (blockedHostSuffixes.some((suffix) => hostname.endsWith(suffix))) return null
    if (isIP(hostname.replace(/^\[|\]$/g, ''))) return null
    parsed.hash = parsed.hash.slice(0, 512)
    return parsed.toString()
  } catch {
    return null
  }
}

async function openExternalUrl(value, shellApi) {
  const url = validatedExternalUrl(value)
  if (!url) throw new Error('External link is not allowed')
  if (!shellApi || typeof shellApi.openExternal !== 'function') throw new Error('External link service is unavailable')
  await shellApi.openExternal(url, { activate: true, logUsage: false })
  return true
}

module.exports = { MAX_EXTERNAL_URL_LENGTH, openExternalUrl, validatedExternalUrl }
