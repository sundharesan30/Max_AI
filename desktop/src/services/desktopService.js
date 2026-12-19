function desktopApi() {
  return globalThis.window?.mymateDesktop
}

export async function scheduleDesktopReminder(reminder, notificationsEnabled = true) {
  const api = desktopApi()
  if (!api || !notificationsEnabled || !reminder.enabled) return { scheduled: false }
  return api.scheduleReminder({
    id: reminder.id,
    title: reminder.title,
    description: reminder.description || '',
    date: reminder.date,
    time: reminder.time,
    repeat: reminder.repeat,
  })
}

export async function cancelDesktopReminder(id) {
  return desktopApi()?.cancelReminder(id) || { cancelled: false }
}

export async function testDesktopNotification(payload = { title: 'MAX', body: 'Desktop notifications are working.' }) {
  return desktopApi()?.showNotification({ title: payload.title || 'MAX', body: payload.body || '' }) || { shown: false }
}

export async function getDesktopVersion() {
  return desktopApi()?.getAppVersion() || 'Web preview'
}

export function reloadDesktopApplication() {
  const api = desktopApi()
  if (typeof api?.reloadWindow === 'function') return api.reloadWindow()
  globalThis.window?.location?.reload?.()
  return true
}

export function prepareApprovedDesktopAction(action, settings = {}) {
  if (action?.type !== 'OPEN_COLLEGE_MAIL' && action?.type !== 'OPEN_MAIL_WEB') return action
  const requestedProvider = String(action.provider || 'DEFAULT').toUpperCase()
  const provider = requestedProvider === 'GMAIL'
    ? 'gmail'
    : requestedProvider === 'OUTLOOK'
      ? 'outlook'
      : settings.collegeMailProvider === 'outlook'
        ? 'outlook'
        : 'gmail'
  const account = typeof settings.collegeMailAccount === 'string'
    && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(settings.collegeMailAccount.trim())
    ? settings.collegeMailAccount.trim().toLowerCase().slice(0, 254)
    : ''
  return {
    type: 'OPEN_COLLEGE_MAIL',
    provider,
    account,
  }
}

const AGENT_STEP_ACTIONS = new Set([
  'OPEN_FOLDER',
  'LIST_DIRECTORY',
  'READ_FILE',
  'CREATE_FOLDER',
  'CREATE_FILE',
  'EDIT_FILE',
  'RENAME_FILE',
  'MOVE_FILE',
  'COPY_FILE',
  'DELETE_FILE',
  'RUN_PROJECT_COMMAND',
  'ORGANIZE_FOLDER',
  'DIAGNOSE_ERROR',
  'CLOSE_APPLICATION',
  'DOWNLOAD_FILE',
  'SEARCH_FILES',
  'OPEN_FILE_PATH',
])

export function formatDesktopOutcomeReply(outcome, fallbackType = 'ACTION') {
  if (!outcome) return ''
  if (!outcome.executed) return outcome.label || `${fallbackType} could not complete.`
  const type = String(outcome.type || fallbackType || '').toUpperCase()
  if (type === 'LIST_DIRECTORY' && Array.isArray(outcome.items)) {
    const lines = outcome.items.slice(0, 25).map((item) => `- ${item.kind === 'directory' ? '📁' : '📄'} \`${item.name}\``)
    return lines.length
      ? `Listed **${outcome.path}** (${outcome.items.length} item${outcome.items.length === 1 ? '' : 's'}):\n\n${lines.join('\n')}`
      : `**${outcome.path}** is empty.`
  }
  if (type === 'SEARCH_FILES' && Array.isArray(outcome.matches)) {
    const lines = outcome.matches.slice(0, 25).map((m) => `- \`${m.path}\` (${m.kind})`)
    return lines.length
      ? `Found **${outcome.matches.length}** match${outcome.matches.length === 1 ? '' : 'es'} in **${outcome.path}**:\n\n${lines.join('\n')}`
      : `No matching files found inside **${outcome.path}**.`
  }
  if (type === 'READ_FILE' && typeof outcome.content === 'string') {
    const snippet = outcome.content.slice(0, 4000)
    return `Read **${outcome.path}** (${outcome.size || snippet.length} bytes):\n\n\`\`\`\n${snippet}${outcome.content.length > 4000 ? '\n... (truncated)' : ''}\n\`\`\``
  }
  if (type === 'ORGANIZE_FOLDER') {
    const cats = Object.entries(outcome.categories || {}).map(([k, v]) => `${k}: ${v}`).join(', ')
    return outcome.movedCount
      ? `Organized **${outcome.movedCount}** file${outcome.movedCount === 1 ? '' : 's'} in **${outcome.path}**${cats ? ` (${cats})` : ''}.`
      : `**${outcome.path}** had no top-level files to organize.`
  }
  if ((type === 'RUN_PROJECT_COMMAND' || type === 'DIAGNOSE_ERROR') && outcome.command) {
    const outBlock = [outcome.stdout, outcome.stderr].filter(Boolean).join('\n').slice(0, 3500)
    return `Command \`${outcome.command}\` in \`${outcome.cwd || outcome.path}\` exited with code **${outcome.exitCode}**${outcome.packageName ? ` (${outcome.packageName})` : ''}${outBlock ? `:\n\n\`\`\`\n${outBlock}\n\`\`\`` : '.'}`
  }
  if (type === 'OPEN_APPLICATION' || type === 'OPEN_URL') {
    if (outcome.launchedAs === 'website' && outcome.url) {
      return `Opened **${outcome.label || outcome.url}** (${outcome.url}) in your default browser.`
    }
    if (outcome.launchedAs === 'application_with_url') {
      return `Opened **${outcome.application}** with ${outcome.url}.`
    }
    return `Opened **${outcome.label || outcome.application || outcome.url || 'target'}**.`
  }
  return `Done — completed ${outcome.label || type}.`
}

export async function pickTrustedFolder() {
  const api = desktopApi()
  if (typeof api?.pickTrustedFolder !== 'function') return null
  return api.pickTrustedFolder()
}

export async function getDesktopCapabilities() {
  const api = desktopApi()
  if (typeof api?.getSystemCapabilities !== 'function') {
    return { platform: 'web', vscodeAvailable: false, universalAppDiscovery: false, allowlistedCommands: [], closableApps: [] }
  }
  return api.getSystemCapabilities()
}

export async function discoverDesktopApplications(forceRefresh = false) {
  const api = desktopApi()
  if (typeof api?.discoverInstalledApps !== 'function') return []
  return api.discoverInstalledApps(Boolean(forceRefresh))
}

export async function executeDesktopAgentStep(step, trustedFolders = []) {
  const api = desktopApi()
  if (typeof api?.executeAgentStep !== 'function') {
    throw new Error('Desktop agent controls require the Electron desktop app.')
  }
  return api.executeAgentStep(step, { trustedFolders })
}

export async function cancelDesktopAgentRun(runId) {
  const api = desktopApi()
  if (!runId || typeof api?.cancelAgentTask !== 'function') return false
  try {
    return Boolean(await api.cancelAgentTask(runId))
  } catch {
    return false
  }
}

export function subscribeDesktopAgentProgress(callback) {
  const api = desktopApi()
  if (typeof api?.onAgentProgress !== 'function' || typeof callback !== 'function') {
    return () => {}
  }
  return api.onAgentProgress(callback)
}

export async function executeApprovedDesktopAction(action, settings = {}, options = {}) {
  const api = desktopApi()
  const prepared = prepareApprovedDesktopAction(action, settings)
  const trustedFolders = Array.isArray(settings?.trustedFolders) ? settings.trustedFolders : []

  if (AGENT_STEP_ACTIONS.has(prepared?.type)) {
    if (typeof api?.executeAgentStep === 'function') {
      const runId = options.runId || `chat-run-${Date.now()}-${Math.random().toString(16).slice(2, 8)}`
      const timeoutMs = Number(options.timeoutMs) > 0 ? Number(options.timeoutMs) : 35_000
      const stepPayload = { ...prepared, runId }
      let timer
      let onAbort
      try {
        const result = await new Promise((resolve, reject) => {
          if (options.signal?.aborted) {
            const abortErr = new Error('Operation cancelled by user.')
            abortErr.code = 'CANCELLED'
            reject(abortErr)
            return
          }
          onAbort = () => {
            void cancelDesktopAgentRun(runId)
            const abortErr = new Error('Operation cancelled by user.')
            abortErr.code = 'CANCELLED'
            reject(abortErr)
          }
          options.signal?.addEventListener?.('abort', onAbort, { once: true })
          timer = setTimeout(() => {
            void cancelDesktopAgentRun(runId)
            const timeoutErr = new Error(`Desktop step "${prepared.type}" timed out after ${Math.round(timeoutMs / 1000)}s.`)
            timeoutErr.code = 'EXECUTION_TIMEOUT'
            reject(timeoutErr)
          }, timeoutMs)
          Promise.resolve(api.executeAgentStep(stepPayload, { trustedFolders }))
            .then(resolve, reject)
        })
        return {
          ...result,
          label: result.path || result.url || result.application || prepared.type,
        }
      } finally {
        clearTimeout(timer)
        options.signal?.removeEventListener?.('abort', onAbort)
      }
    }
    throw new Error(`${prepared.type} requires the Electron desktop app with trusted folders configured.`)
  }

  if (typeof api?.executeApprovedAction === 'function') {
    return api.executeApprovedAction(prepared)
  }

  if (prepared?.type === 'OPEN_URL' && prepared.url) {
    window.open(prepared.url, '_blank', 'noopener,noreferrer')
    return { executed: true, verified: true, launchedAs: 'website', type: 'OPEN_URL', url: prepared.url, label: prepared.label || prepared.url }
  }

  if (!prepared?.type) return { executed: false, label: 'Invalid action' }

  if (prepared.type === 'OPEN_YOUTUBE') {
    const query = (prepared.query || '').trim()
    let url = 'https://www.youtube.com/'
    if (query) {
      try {
        const searchUrl = `https://www.youtube.com/results?search_query=${encodeURIComponent(query)}`
        const res = await fetch(searchUrl)
        if (res.ok) {
          const html = await res.text()
          const match = html.match(/\/watch\?v=([a-zA-Z0-9_-]{11})/)
          if (match && match[1]) {
            url = `https://www.youtube.com/watch?v=${match[1]}&autoplay=1`
          } else {
            url = searchUrl
          }
        } else {
          url = searchUrl
        }
      } catch {
        url = `https://www.youtube.com/results?search_query=${encodeURIComponent(query)}`
      }
    }
    window.open(url, '_blank', 'noopener,noreferrer')
    return { executed: true, type: prepared.type, label: query ? `playing “${query}” on YouTube` : 'YouTube' }
  }

  if (prepared.type === 'WEB_SEARCH') {
    const url = `https://www.google.com/search?q=${encodeURIComponent(prepared.query || '')}`
    window.open(url, '_blank', 'noopener,noreferrer')
    return { executed: true, type: prepared.type, label: `Google search for “${prepared.query}”` }
  }

  if (prepared.type === 'OPEN_COLLEGE_MAIL') {
    const url = prepared.provider === 'outlook'
      ? `https://outlook.office.com/mail/${prepared.account ? `?login_hint=${encodeURIComponent(prepared.account)}` : ''}`
      : `https://mail.google.com/mail/u/0/${prepared.account ? `?authuser=${encodeURIComponent(prepared.account)}` : ''}#inbox`
    window.open(url, '_blank', 'noopener,noreferrer')
    return { executed: true, type: prepared.type, label: `${prepared.provider === 'outlook' ? 'Outlook' : 'Gmail'} college inbox` }
  }

  if (prepared.type === 'COMPOSE_EMAIL') {
    const url = `mailto:${encodeURIComponent(prepared.recipient)}?subject=${encodeURIComponent(prepared.subject || '')}&body=${encodeURIComponent(prepared.body || '')}`
    window.open(url, '_blank')
    return { executed: true, type: prepared.type, label: `email draft to ${prepared.recipient}` }
  }

  if (prepared.type === 'COMPOSE_WHATSAPP') {
    const url = `https://wa.me/${prepared.phone}?text=${encodeURIComponent(prepared.message || '')}`
    window.open(url, '_blank', 'noopener,noreferrer')
    return { executed: true, type: prepared.type, label: `WhatsApp message to +${prepared.phone}` }
  }

  if (prepared.type === 'OPEN_APPLICATION') {
    if (prepared.url || prepared.fallbackUrl) {
      const dest = prepared.url || prepared.fallbackUrl
      window.open(dest, '_blank', 'noopener,noreferrer')
      return { executed: true, verified: true, launchedAs: 'website', type: prepared.type, url: dest, label: prepared.displayName || dest }
    }
    if (/whatsapp/i.test(prepared.application || '')) {
      window.open('https://web.whatsapp.com/', '_blank', 'noopener,noreferrer')
      return { executed: true, type: prepared.type, label: 'WhatsApp Web' }
    }
    if (/browser|chrome|edge|firefox/i.test(prepared.application || '')) {
      window.open('https://www.google.com/', '_blank', 'noopener,noreferrer')
      return { executed: true, type: prepared.type, label: 'Web browser' }
    }
    return { executed: false, label: `${prepared.application} can only be opened when running the desktop app` }
  }

  return { executed: false, label: 'Desktop action service is unavailable' }
}

export async function getDesktopMicrophoneAccess() {
  if (!globalThis.window?.mymateDesktop?.getMicrophoneAccess) return 'unknown'
  const status = await globalThis.window.mymateDesktop.getMicrophoneAccess()
  return ['granted', 'denied', 'restricted', 'not-determined', 'unknown'].includes(status)
    ? status
    : 'unknown'
}

export async function openDesktopMicrophoneSettings() {
  if (!globalThis.window?.mymateDesktop?.openMicrophoneSettings) return false
  return Boolean(await globalThis.window.mymateDesktop.openMicrophoneSettings())
}

export async function getDesktopCameraAccess() {
  if (!globalThis.window?.mymateDesktop?.getCameraAccess) return 'unknown'
  const status = await globalThis.window.mymateDesktop.getCameraAccess()
  return ['granted', 'denied', 'restricted', 'not-determined', 'unknown'].includes(status)
    ? status
    : 'unknown'
}

export async function openDesktopCameraSettings() {
  if (!globalThis.window?.mymateDesktop?.openCameraSettings) return false
  return Boolean(await globalThis.window.mymateDesktop.openCameraSettings())
}

export async function setDesktopPetCharacter(character) {
  return desktopApi()?.setPetCharacter(character) || false
}

export async function setDesktopPetVisibility(visible) {
  return desktopApi()?.setPetVisible(Boolean(visible)) || false
}

export async function getBackgroundAssistantStatus() {
  const api = desktopApi()
  if (typeof api?.getBackgroundStatus !== 'function') {
    return {
      supported: false,
      config: { minimizeToTray: true, launchOnStartup: false, globalShortcut: 'Alt+Space' },
      activeCount: 0,
      recoveredCount: 0,
      tasks: [],
      allowedShortcuts: ['Alt+Space', 'CommandOrControl+Shift+Space', 'CommandOrControl+Alt+M', 'CommandOrControl+Shift+M'],
    }
  }
  const status = await api.getBackgroundStatus()
  return { supported: true, ...status }
}

export async function updateBackgroundAssistantConfig(config) {
  const api = desktopApi()
  if (typeof api?.updateBackgroundConfig !== 'function') return null
  return api.updateBackgroundConfig(config)
}

export async function registerDesktopBackgroundTask(payload) {
  return desktopApi()?.registerBackgroundTask?.(payload) || null
}

export async function updateDesktopBackgroundTask(id, patch) {
  if (!id) return null
  return desktopApi()?.updateBackgroundTask?.(id, patch) || null
}

export async function cancelDesktopBackgroundTask(id) {
  if (!id) return false
  return Boolean(await desktopApi()?.cancelBackgroundTask?.(id))
}

export async function clearCompletedDesktopBackgroundTasks() {
  return desktopApi()?.clearCompletedBackgroundTasks?.() || null
}

export async function saveGeneratedArtifact({ filename, base64, mimeType = 'application/octet-stream', trustedPath = null, trustedFolders = [] }) {
  const api = desktopApi()
  if (typeof api?.saveGeneratedFile === 'function') {
    return api.saveGeneratedFile({ filename, base64, mimeType, trustedPath, trustedFolders })
  }
  const binary = atob(base64)
  const bytes = new Uint8Array(binary.length)
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i)
  const blob = new Blob([bytes], { type: mimeType })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  document.body.appendChild(link)
  link.click()
  link.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
  return { saved: true, path: filename, sizeBytes: bytes.length }
}
