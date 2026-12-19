const path = require('node:path')
const { existsSync } = require('node:fs')
const { spawn } = require('node:child_process')
const {
  isBlockedShellTarget,
  isValidHttpsUrl,
  launchApplicationOrWebsite,
} = require('./universalLauncher.cjs')

const APPLICATIONS = new Set([
  'browser',
  'calculator',
  'file_explorer',
  'notepad',
  'settings',
  'vscode',
  'whatsapp',
])

const APPLICATION_LABELS = Object.freeze({
  browser: 'your default browser',
  calculator: 'Calculator',
  file_explorer: 'File Explorer',
  notepad: 'Notepad',
  settings: 'Windows Settings',
  vscode: 'Visual Studio Code',
  whatsapp: 'WhatsApp',
})

function plainObject(value) {
  return value && typeof value === 'object' && !Array.isArray(value)
}

function exactKeys(value, expected) {
  const keys = Object.keys(value).sort()
  return keys.length === expected.length && keys.every((key, index) => key === [...expected].sort()[index])
}

function validEmail(value) {
  return typeof value === 'string'
    && value.length <= 254
    && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)
}

function validBoundedText(value, max, required = false) {
  return typeof value === 'string'
    && value.length <= max
    && (!required || value.trim().length > 0)
}

function validAllowedKeys(value, required, optional = []) {
  const allowed = new Set([...required, ...optional])
  const keys = Object.keys(value)
  return required.every((k) => keys.includes(k)) && keys.every((k) => allowed.has(k))
}

function validatedDesktopAction(value) {
  if (!plainObject(value) || typeof value.type !== 'string') return null
  if (value.type === 'OPEN_APPLICATION') {
    if (!validAllowedKeys(value, ['type', 'application'], ['url', 'fallbackUrl', 'displayName'])) return null
    if (!validBoundedText(value.application, 120, true) || /[\0\r\n]/.test(value.application)) return null
    if (isBlockedShellTarget(value.application)) return null
    if (value.url !== undefined && value.url !== null && !isValidHttpsUrl(value.url)) return null
    if (value.fallbackUrl !== undefined && value.fallbackUrl !== null && !isValidHttpsUrl(value.fallbackUrl)) return null
    if (value.displayName !== undefined && value.displayName !== null && !validBoundedText(value.displayName, 120, true)) return null
    return {
      type: value.type,
      application: value.application.trim(),
      ...(value.url ? { url: value.url } : {}),
      ...(value.fallbackUrl ? { fallbackUrl: value.fallbackUrl } : {}),
      ...(value.displayName ? { displayName: value.displayName.trim() } : {}),
    }
  }
  if (value.type === 'OPEN_URL') {
    if (!validAllowedKeys(value, ['type', 'url'], ['browser', 'label'])) return null
    if (!isValidHttpsUrl(value.url) || String(value.url).length > 1000) return null
    if (value.browser !== undefined && value.browser !== null) {
      if (!validBoundedText(value.browser, 60, true) || isBlockedShellTarget(value.browser)) return null
    }
    if (value.label !== undefined && value.label !== null && !validBoundedText(value.label, 120, true)) return null
    return {
      type: value.type,
      url: value.url,
      ...(value.browser ? { browser: value.browser.trim() } : {}),
      ...(value.label ? { label: value.label.trim() } : {}),
    }
  }
  if (value.type === 'OPEN_COLLEGE_MAIL') {
    if (!exactKeys(value, ['type', 'provider', 'account'])
      || !['gmail', 'outlook'].includes(value.provider)
      || (value.account !== '' && !validEmail(value.account))) return null
    return {
      type: value.type,
      provider: value.provider,
      account: value.account.toLowerCase(),
    }
  }
  if (value.type === 'COMPOSE_EMAIL') {
    if (!exactKeys(value, ['type', 'recipient', 'subject', 'body'])
      || !validEmail(value.recipient)
      || !validBoundedText(value.subject, 180, true)
      || !validBoundedText(value.body, 4000, true)) return null
    return {
      type: value.type,
      recipient: value.recipient,
      subject: value.subject.trim(),
      body: value.body.trim(),
    }
  }
  if (value.type === 'WEB_SEARCH') {
    if (!exactKeys(value, ['type', 'query']) || !validBoundedText(value.query, 300, true)) return null
    return { type: value.type, query: value.query.trim() }
  }
  if (value.type === 'OPEN_YOUTUBE') {
    if (!exactKeys(value, ['type', 'query']) || !validBoundedText(value.query, 300)) return null
    return { type: value.type, query: value.query.trim() }
  }
  if (value.type === 'COMPOSE_WHATSAPP') {
    if (!exactKeys(value, ['type', 'phone', 'message'])
      || typeof value.phone !== 'string'
      || !/^\d{8,15}$/.test(value.phone)
      || !validBoundedText(value.message, 2000, true)) return null
    return {
      type: value.type,
      phone: value.phone,
      message: value.message.trim(),
    }
  }
  return null
}

function mailtoUrl(action) {
  const query = new URLSearchParams({
    subject: action.subject,
    body: action.body,
  })
  return `mailto:${encodeURIComponent(action.recipient)}?${query.toString()}`
}

function collegeMailUrl(action) {
  if (action.provider === 'outlook') {
    const url = new URL('https://outlook.office.com/mail/')
    if (action.account) url.searchParams.set('login_hint', action.account)
    return url.toString()
  }
  const url = new URL('https://mail.google.com/mail/u/0/')
  if (action.account) url.searchParams.set('authuser', action.account)
  url.hash = 'inbox'
  return url.toString()
}

function firefoxCandidates(environment = process.env) {
  return [
    environment.ProgramFiles && path.win32.join(environment.ProgramFiles, 'Mozilla Firefox', 'firefox.exe'),
    environment['ProgramFiles(x86)'] && path.win32.join(environment['ProgramFiles(x86)'], 'Mozilla Firefox', 'firefox.exe'),
    environment.LOCALAPPDATA && path.win32.join(environment.LOCALAPPDATA, 'Programs', 'Mozilla Firefox', 'firefox.exe'),
  ].filter(Boolean)
}

function firefoxExecutable(environment = process.env, fileExists = existsSync) {
  return firefoxCandidates(environment).find((candidate) => fileExists(candidate)) || 'firefox.exe'
}

function openInFirefox(url, {
  environment = process.env,
  fileExists = existsSync,
  spawnProcess = spawn,
} = {}) {
  const destination = new URL(url)
  if (!['mail.google.com', 'outlook.office.com'].includes(destination.hostname)
    || destination.protocol !== 'https:') {
    return Promise.reject(new Error('Firefox mail destination is not allowed'))
  }
  return new Promise((resolve, reject) => {
    const child = spawnProcess(
      firefoxExecutable(environment, fileExists),
      ['-new-tab', destination.toString()],
      {
        detached: true,
        shell: false,
        stdio: 'ignore',
        windowsHide: true,
      },
    )
    child.once('error', () => reject(new Error('Firefox is not installed or could not be opened')))
    child.once('spawn', () => {
      child.unref()
      resolve()
    })
  })
}

function googleSearchUrl(query) {
  const url = new URL('https://www.google.com/search')
  url.searchParams.set('q', query)
  return url.toString()
}

function youtubeUrl(query) {
  if (!query) return 'https://www.youtube.com/'
  const url = new URL('https://www.youtube.com/results')
  url.searchParams.set('search_query', query)
  return url.toString()
}

async function resolveYoutubeUrl(query, fetchImplementation = globalThis.fetch) {
  if (!query || !query.trim()) return 'https://www.youtube.com/'
  const trimmed = query.trim()
  try {
    const searchUrl = `https://www.youtube.com/results?search_query=${encodeURIComponent(trimmed)}`
    const controller = new AbortController()
    const timeoutId = setTimeout(() => controller.abort(), 2500)
    const response = await fetchImplementation(searchUrl, {
      signal: controller.signal,
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
        'Accept-Language': 'en-US,en;q=0.9',
      },
    })
    clearTimeout(timeoutId)
    if (response?.ok) {
      const html = await response.text()
      const match = html.match(/\/watch\?v=([a-zA-Z0-9_-]{11})/)
      if (match && match[1]) {
        return `https://www.youtube.com/watch?v=${match[1]}&autoplay=1`
      }
    }
  } catch {
    // If search resolution fails or times out, fallback to search results URL
  }
  return youtubeUrl(trimmed)
}

function whatsappUrl(action) {
  const url = new URL(`https://wa.me/${action.phone}`)
  url.searchParams.set('text', action.message)
  return url.toString()
}

async function openKnownApplication(action, shellApi, systemRoot, runtime = {}) {
  const application = typeof action === 'string' ? action : action.application
  const lower = String(application || '').toLowerCase()
  const root = systemRoot || 'C:\\Windows'
  if ((lower === 'calculator' || lower === 'notepad') && !action?.url) {
    const executable = path.win32.join(root, 'System32', lower === 'calculator' ? 'calc.exe' : 'notepad.exe')
    const error = await shellApi.openPath(executable)
    if (error) throw new Error(`Windows could not open ${APPLICATION_LABELS[lower]}`)
    return {
      executed: true,
      verified: true,
      launchedAs: 'application',
      type: 'OPEN_APPLICATION',
      application: lower,
      label: APPLICATION_LABELS[lower],
    }
  }
  if ((lower === 'file_explorer' || lower === 'file explorer') && !action?.url) {
    const error = await shellApi.openPath(path.win32.join(root, 'explorer.exe'))
    if (error) throw new Error('Windows could not open File Explorer')
    return {
      executed: true,
      verified: true,
      launchedAs: 'application',
      type: 'OPEN_APPLICATION',
      application: 'file_explorer',
      label: APPLICATION_LABELS.file_explorer,
    }
  }
  const result = await launchApplicationOrWebsite(
    typeof action === 'string' ? { application: action } : action,
    shellApi,
    {
      ...runtime,
      env: runtime.env || { ...process.env, SystemRoot: root },
    },
  )
  return {
    ...result,
    type: 'OPEN_APPLICATION',
    application: result.application || application,
    label: result.label || APPLICATION_LABELS[lower] || action?.displayName || application,
  }
}

async function executeDesktopAction(
  value,
  shellApi,
  systemRoot = process.env.SystemRoot,
  runtime = {},
) {
  const action = validatedDesktopAction(value)
  if (!action) throw new Error('Desktop action is not allowed')
  if (!shellApi || typeof shellApi.openExternal !== 'function' || typeof shellApi.openPath !== 'function') {
    throw new Error('Desktop action service is unavailable')
  }
  if (action.type === 'OPEN_APPLICATION') {
    return openKnownApplication(action, shellApi, systemRoot, runtime)
  }
  if (action.type === 'OPEN_URL') {
    const result = await launchApplicationOrWebsite(
      { url: action.url, browser: action.browser, displayName: action.label || action.url },
      shellApi,
      runtime,
    )
    return {
      ...result,
      executed: true,
      verified: true,
      type: action.type,
      url: action.url,
      label: action.label || result.label || action.url,
    }
  }
  if (action.type === 'OPEN_COLLEGE_MAIL') {
    await (runtime.openFirefox || openInFirefox)(collegeMailUrl(action))
    return {
      executed: true,
      type: action.type,
      label: `${action.provider === 'outlook' ? 'Microsoft 365' : 'Gmail'} college inbox in Firefox`,
    }
  }
  if (action.type === 'COMPOSE_EMAIL') {
    await shellApi.openExternal(mailtoUrl(action), { activate: true, logUsage: false })
    return {
      executed: true,
      type: action.type,
      label: `an email draft to ${action.recipient}`,
    }
  }
  if (action.type === 'WEB_SEARCH') {
    await shellApi.openExternal(googleSearchUrl(action.query), { activate: true, logUsage: false })
    return {
      executed: true,
      verified: true,
      launchedAs: 'website',
      type: action.type,
      label: `Google results for “${action.query}”`,
    }
  }
  if (action.type === 'OPEN_YOUTUBE') {
    const targetUrl = await (runtime.resolveYoutubeUrl || resolveYoutubeUrl)(action.query)
    await shellApi.openExternal(targetUrl, { activate: true, logUsage: false })
    const isDirectWatch = targetUrl.includes('/watch?v=')
    return {
      executed: true,
      verified: true,
      launchedAs: 'website',
      type: action.type,
      label: action.query
        ? (isDirectWatch ? `playing “${action.query}” on YouTube` : `YouTube results for “${action.query}”`)
        : 'YouTube',
    }
  }
  await shellApi.openExternal(whatsappUrl(action), { activate: true, logUsage: false })
  return {
    executed: true,
    type: action.type,
    label: `a WhatsApp message draft for +${action.phone}`,
  }
}

module.exports = {
  APPLICATIONS,
  APPLICATION_LABELS,
  collegeMailUrl,
  executeDesktopAction,
  firefoxCandidates,
  firefoxExecutable,
  googleSearchUrl,
  mailtoUrl,
  openInFirefox,
  resolveYoutubeUrl,
  validatedDesktopAction,
  whatsappUrl,
  youtubeUrl,
}
