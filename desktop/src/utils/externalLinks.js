const blockedHostSuffixes = ['.local', '.localhost', '.internal', '.home', '.lan']

export function trustedExternalWebUrl(value) {
  if (typeof value !== 'string' || !value.trim() || value.length > 2048) return null
  try {
    const parsed = new URL(value)
    const hostname = parsed.hostname.toLowerCase().replace(/\.$/, '')
    if (parsed.protocol !== 'https:' || parsed.username || parsed.password || !hostname) return null
    if (hostname === 'localhost' || hostname === 'localhost.localdomain') return null
    if (blockedHostSuffixes.some((suffix) => hostname.endsWith(suffix))) return null
    if (/^\[.*\]$/.test(hostname) || /^\d{1,3}(?:\.\d{1,3}){3}$/.test(hostname)) return null
    parsed.hash = parsed.hash.slice(0, 512)
    return parsed.toString()
  } catch {
    return null
  }
}
