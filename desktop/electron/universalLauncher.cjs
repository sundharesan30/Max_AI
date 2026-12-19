const fs = require('node:fs')
const fsp = require('node:fs/promises')
const path = require('node:path')
const { execFile, spawn } = require('node:child_process')
const { promisify } = require('node:util')

const execFileAsync = promisify(execFile)

const DISCOVERY_CACHE_TTL_MS = 60_000
const DISCOVERY_TIMEOUT_MS = 4_500

const BLOCKED_SHELL_NAMES = new Set([
  'powershell',
  'powershell.exe',
  'pwsh',
  'pwsh.exe',
  'windows powershell',
  'developer powershell',
  'cmd',
  'cmd.exe',
  'command prompt',
  'developer command prompt',
  'bash',
  'bash.exe',
  'git bash',
  'sh',
  'sh.exe',
  'wscript',
  'wscript.exe',
  'cscript',
  'cscript.exe',
  'mshta',
  'mshta.exe',
  'regedit',
  'regedit.exe',
  'registry editor',
  'diskpart',
  'diskpart.exe',
  'runas',
  'runas.exe',
  'taskkill',
  'taskkill.exe',
  'net',
  'netsh',
  'sc',
  'schtasks',
  'task scheduler',
])

const APP_SYNONYMS = Object.freeze({
  vscode: ['visual studio code', 'code'],
  'vs code': ['visual studio code', 'code'],
  'visual studio code': ['visual studio code', 'vscode'],
  chrome: ['google chrome', 'chrome'],
  'google chrome': ['google chrome', 'chrome'],
  edge: ['microsoft edge', 'msedge'],
  'microsoft edge': ['microsoft edge', 'edge'],
  word: ['word', 'microsoft word', 'winword'],
  'ms word': ['word', 'microsoft word', 'winword'],
  'microsoft word': ['word', 'microsoft word', 'winword'],
  excel: ['excel', 'microsoft excel'],
  'ms excel': ['excel', 'microsoft excel'],
  'microsoft excel': ['excel', 'microsoft excel'],
  powerpoint: ['powerpoint', 'microsoft powerpoint', 'powerpnt'],
  ppt: ['powerpoint', 'microsoft powerpoint'],
  outlook: ['outlook', 'microsoft outlook'],
  calc: ['calculator'],
  calculator: ['calculator'],
  notepad: ['notepad'],
  'file explorer': ['file explorer', 'explorer', 'windows explorer'],
  file_explorer: ['file explorer', 'explorer'],
  explorer: ['file explorer', 'explorer'],
  settings: ['settings', 'windows settings', 'ms-settings'],
  'windows settings': ['settings', 'windows settings'],
  vlc: ['vlc media player', 'vlc'],
  paint: ['paint'],
  mspaint: ['paint', 'mspaint'],
  whatsapp: ['whatsapp', 'whatsapp desktop'],
  spotify: ['spotify', 'spotify music'],
  youtube: ['youtube'],
  chatgpt: ['chatgpt', 'openai chatgpt'],
  docker: ['docker desktop'],
  jiohotstar: ['jiohotstar', 'jio hotstar', 'hotstar', 'gio hostar', 'jiohostar', 'hotstor', 'astar', 'jio or star'],
  'jio hotstar': ['jiohotstar', 'jio hotstar', 'hotstar'],
  hotstar: ['jiohotstar', 'hotstar', 'disney+ hotstar'],
  'gio hostar': ['jiohotstar', 'jio hotstar', 'hotstar'],
  'jio or star': ['jiohotstar', 'jio hotstar', 'hotstar'],
  hotstor: ['jiohotstar', 'jio hotstar', 'hotstar'],
  astar: ['jiohotstar', 'hotstar'],
  whatsap: ['whatsapp', 'whatsapp desktop'],
  spotfy: ['spotify', 'spotify music'],
})

const SKIP_SHORTCUT_PATTERNS = [
  /\buninstall\b/i,
  /\buninst\b/i,
  /\bupdate\s+check/i,
  /\bcheck\s+for\s+.+\s+updates?\b/i,
  /\brelease\s+notes\b/i,
  /\bdocumentation\b/i,
  /\bfaq\b/i,
  /\breset\s+preferences\b/i,
  /\binstallation\s+notes\b/i,
]

let cachedApps = null
let cachedAt = 0

function normalizeAppToken(value) {
  return String(value || '')
    .toLowerCase()
    .replace(/[_-]+/g, ' ')
    .replace(/[^a-z0-9.+ ]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

function cleanTargetQuery(value) {
  let text = normalizeAppToken(value)
  text = text
    .replace(/^(?:the|my|a|an)\s+/i, '')
    .replace(/\s+(?:app|application|program|software|desktop\s+app)$/i, '')
    .trim()
  return text
}

/**
 * Blocks command shells, scripting hosts, and administrative tools from being
 * invoked through the ordinary application launcher permission.
 */
function isBlockedShellTarget(value) {
  const normalized = normalizeAppToken(value)
  if (!normalized) return false
  if (BLOCKED_SHELL_NAMES.has(normalized)) return true
  const base = normalizeAppToken(path.basename(String(value || '')))
  if (BLOCKED_SHELL_NAMES.has(base)) return true
  return /\b(?:powershell|pwsh|cmd\.exe|command prompt|wscript|cscript|mshta|regedit|diskpart|taskkill)\b/i.test(normalized)
}

function isValidHttpsUrl(url) {
  try {
    const parsed = new URL(String(url || ''))
    return parsed.protocol === 'https:'
  } catch {
    return false
  }
}

function isSafeUriScheme(scheme) {
  return /^[a-z][a-z0-9+.-]{1,30}$/i.test(String(scheme || ''))
}

async function isUriProtocolRegistered(scheme, runtime = {}) {
  if (process.platform !== 'win32' && !runtime.execFileImpl) return false
  const clean = String(scheme || '').replace(/:.*$/, '').trim()
  if (!isSafeUriScheme(clean)) return false
  const execFn = runtime.execFileImpl || execFileAsync
  try {
    const { stdout } = await execFn('reg.exe', ['query', `HKEY_CLASSES_ROOT\\${clean}`, '/v', 'URL Protocol'], {
      timeout: 2000,
      windowsHide: true,
    })
    return Boolean(stdout && stdout.includes('URL Protocol'))
  } catch {
    // Fallback: some Windows system schemes (e.g., ms-settings) register shell\open\command directly
    try {
      const { stdout } = await execFn('reg.exe', ['query', `HKEY_CLASSES_ROOT\\${clean}\\shell\\open\\command`], {
        timeout: 2000,
        windowsHide: true,
      })
      return Boolean(stdout && stdout.trim())
    } catch {
      return false
    }
  }
}

async function scanDirectoryShortcuts(dirPath, items, readShortcutLink, maxDepth = 4, depth = 0) {
  if (!dirPath || depth > maxDepth || !fs.existsSync(dirPath)) return
  const entries = await fsp.readdir(dirPath, { withFileTypes: true }).catch(() => [])
  for (const entry of entries) {
    const fullPath = path.join(dirPath, entry.name)
    if (entry.isDirectory()) {
      await scanDirectoryShortcuts(fullPath, items, readShortcutLink, maxDepth, depth + 1)
      continue
    }
    const ext = path.extname(entry.name).toLowerCase()
    if (!['.lnk', '.url', '.appref-ms'].includes(ext)) continue
    const baseName = path.basename(entry.name, ext).trim()
    if (!baseName || SKIP_SHORTCUT_PATTERNS.some((pattern) => pattern.test(baseName))) continue
    if (isBlockedShellTarget(baseName)) continue

    let targetPath = ''
    let shortcutArgs = ''
    if (ext === '.lnk' && typeof readShortcutLink === 'function') {
      try {
        const info = readShortcutLink(fullPath)
        targetPath = String(info?.target || '').trim()
        shortcutArgs = String(info?.args || '').trim()
      } catch {
        // Invalid or non-standard shortcut; still launchable via shell.openPath
      }
    }
    if (targetPath && isBlockedShellTarget(targetPath)) continue

    items.push({
      id: `shortcut:${fullPath.toLowerCase()}`,
      name: baseName,
      normalizedName: normalizeAppToken(baseName),
      source: 'start_menu',
      launchKind: ext === '.lnk' && targetPath && /\.exe$/i.test(targetPath) && !shortcutArgs && fs.existsSync(targetPath)
        ? 'shortcut_with_exe'
        : 'shortcut',
      shortcutPath: fullPath,
      executablePath: targetPath && fs.existsSync(targetPath) ? targetPath : null,
      appId: null,
    })
  }
}

async function fetchStartApps(runtime = {}) {
  if (process.platform !== 'win32' && !runtime.execFileImpl) return []
  const execFn = runtime.execFileImpl || execFileAsync
  try {
    const { stdout } = await execFn(
      'powershell.exe',
      [
        '-NoProfile',
        '-NonInteractive',
        '-Command',
        '[Console]::OutputEncoding=[System.Text.Encoding]::UTF8; Get-StartApps | Select-Object Name,AppID | ConvertTo-Json -Compress',
      ],
      { timeout: DISCOVERY_TIMEOUT_MS, windowsHide: true, maxBuffer: 4 * 1024 * 1024 },
    )
    const raw = String(stdout || '').trim()
    if (!raw) return []
    const parsed = JSON.parse(raw)
    const rows = Array.isArray(parsed) ? parsed : [parsed]
    const apps = []
    for (const row of rows) {
      const name = String(row?.Name || '').trim()
      const appId = String(row?.AppID || '').trim()
      if (!name || !appId) continue
      if (SKIP_SHORTCUT_PATTERNS.some((pattern) => pattern.test(name))) continue
      if (isBlockedShellTarget(name) || isBlockedShellTarget(appId)) continue
      apps.push({
        id: `startapp:${appId.toLowerCase()}`,
        name,
        normalizedName: normalizeAppToken(name),
        source: 'windows_start_apps',
        launchKind: 'aumid',
        appId,
        executablePath: /\.exe$/i.test(appId) && fs.existsSync(appId) ? appId : null,
        shortcutPath: null,
      })
    }
    return apps
  } catch {
    return []
  }
}

function expandWindowsEnvVars(value, env = process.env) {
  return String(value || '').replace(/%([^%]+)%/g, (match, name) => env[name] || match)
}

async function fetchRegistryAppPaths(runtime = {}) {
  if (process.platform !== 'win32' && !runtime.execFileImpl) return []
  const execFn = runtime.execFileImpl || execFileAsync
  try {
    const script = [
      '[Console]::OutputEncoding=[System.Text.Encoding]::UTF8;',
      '$paths = @();',
      'foreach ($root in @("HKLM:\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\App Paths\\*", "HKCU:\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\App Paths\\*")) {',
      '  Get-ItemProperty -Path $root -ErrorAction SilentlyContinue | ForEach-Object {',
      '    $exe = [string]$_."(default)";',
      '    $key = [string]$_.PSChildName;',
      '    if ($exe) { $paths += [PSCustomObject]@{ Key = $key; Exe = $exe } }',
      '  }',
      '};',
      '$paths | ConvertTo-Json -Compress',
    ].join(' ')
    const { stdout } = await execFn(
      'powershell.exe',
      ['-NoProfile', '-NonInteractive', '-Command', script],
      { timeout: DISCOVERY_TIMEOUT_MS, windowsHide: true, maxBuffer: 2 * 1024 * 1024 },
    )
    const raw = String(stdout || '').trim()
    if (!raw) return []
    const parsed = JSON.parse(raw)
    const rows = Array.isArray(parsed) ? parsed : [parsed]
    const result = []
    for (const row of rows) {
      const cleanExe = expandWindowsEnvVars(String(row?.Exe || '').replace(/^["']|["']$/g, '').trim(), runtime.env || process.env)
      const key = String(row?.Key || '').replace(/\.exe$/i, '').trim()
      if (!cleanExe || !key) continue
      if (isBlockedShellTarget(key) || isBlockedShellTarget(cleanExe)) continue
      if (!fs.existsSync(cleanExe)) continue
      result.push({
        id: `apppath:${key.toLowerCase()}`,
        name: key,
        normalizedName: normalizeAppToken(key),
        source: 'registry_app_paths',
        launchKind: 'executable',
        executablePath: cleanExe,
        appId: null,
        shortcutPath: null,
      })
    }
    return result
  } catch {
    return []
  }
}

async function scanWindowsAppsAliases(env = process.env) {
  const aliasDir = env.LOCALAPPDATA ? path.join(env.LOCALAPPDATA, 'Microsoft', 'WindowsApps') : ''
  if (!aliasDir || !fs.existsSync(aliasDir)) return []
  const entries = await fsp.readdir(aliasDir, { withFileTypes: true }).catch(() => [])
  const items = []
  for (const entry of entries) {
    if (!entry.isFile() && !entry.isSymbolicLink()) continue
    if (!/\.exe$/i.test(entry.name)) continue
    const baseName = path.basename(entry.name, '.exe').trim()
    if (!baseName || isBlockedShellTarget(baseName)) continue
    const aliasPath = path.join(aliasDir, entry.name)
    // Windows 11 UWP app execution aliases are reparse links whose Get-StartApps AppID is preferred
    if (!fs.existsSync(aliasPath)) continue
    items.push({
      id: `alias:${baseName.toLowerCase()}`,
      name: baseName,
      normalizedName: normalizeAppToken(baseName),
      source: 'app_execution_alias',
      launchKind: 'executable',
      executablePath: aliasPath,
      appId: null,
      shortcutPath: null,
    })
  }
  return items
}

function builtinWindowsApps(env = process.env) {
  const sysRoot = env.SystemRoot || 'C:\\Windows'
  const builtIns = [
    { name: 'Calculator', exe: path.win32.join(sysRoot, 'System32', 'calc.exe') },
    { name: 'Notepad', exe: path.win32.join(sysRoot, 'System32', 'notepad.exe') },
    { name: 'File Explorer', exe: path.win32.join(sysRoot, 'explorer.exe') },
    { name: 'Paint', exe: path.win32.join(sysRoot, 'System32', 'mspaint.exe') },
    { name: 'Windows Settings', uri: 'ms-settings:' },
  ]
  const list = []
  for (const item of builtIns) {
    if (item.uri) {
      list.push({
        id: `uri:${item.uri}`,
        name: item.name,
        normalizedName: normalizeAppToken(item.name),
        source: 'windows_uri',
        launchKind: 'uri',
        uri: item.uri,
        executablePath: null,
        appId: null,
        shortcutPath: null,
      })
    } else if (fs.existsSync(item.exe)) {
      list.push({
        id: `builtin:${normalizeAppToken(item.name)}`,
        name: item.name,
        normalizedName: normalizeAppToken(item.name),
        source: 'windows_system',
        launchKind: 'executable',
        executablePath: item.exe,
        appId: null,
        shortcutPath: null,
      })
    }
  }
  return list
}

function mergeDiscoveredApps(lists) {
  const byKey = new Map()
  const priority = {
    registry_app_paths: 5,
    start_menu: 4,
    windows_start_apps: 3,
    app_execution_alias: 2,
    windows_system: 1,
    windows_uri: 1,
  }
  for (const group of lists) {
    for (const item of group) {
      if (!item?.name || !item?.normalizedName) continue
      const key = `${item.normalizedName}::${item.source === 'windows_start_apps' ? 'aumid' : 'exe'}`
      const existing = byKey.get(key)
      if (!existing) {
        byKey.set(key, item)
      } else {
        // Merge metadata so an entry can preserve both executablePath and appId/shortcutPath
        const keepNew = (priority[item.source] || 0) > (priority[existing.source] || 0)
        byKey.set(key, {
          ...(keepNew ? existing : item),
          ...(keepNew ? item : existing),
          executablePath: item.executablePath || existing.executablePath || null,
          shortcutPath: item.shortcutPath || existing.shortcutPath || null,
          appId: item.appId || existing.appId || null,
          uri: item.uri || existing.uri || null,
        })
      }
    }
  }
  // Merge identical normalized names by carrying appId/executablePath across sources
  const unified = new Map()
  for (const entry of byKey.values()) {
    const prev = unified.get(entry.normalizedName)
    if (!prev) {
      unified.set(entry.normalizedName, entry)
    } else {
      const preferNew = (priority[entry.source] || 0) > (priority[prev.source] || 0)
      unified.set(entry.normalizedName, {
        ...(preferNew ? entry : prev),
        executablePath: prev.executablePath || entry.executablePath || null,
        shortcutPath: prev.shortcutPath || entry.shortcutPath || null,
        appId: prev.appId || entry.appId || null,
        uri: prev.uri || entry.uri || null,
      })
    }
  }
  return [...unified.values()].sort((a, b) => a.name.localeCompare(b.name))
}

/**
 * Discovers legitimate user-accessible Windows applications from Start Menu shortcuts,
 * Get-StartApps (Win32 + UWP + MSIX + PWAs), Registry App Paths, and WindowsApps aliases.
 */
async function discoverWindowsApplications({ forceRefresh = false, runtime = {} } = {}) {
  const now = Date.now()
  if (!forceRefresh && cachedApps && now - cachedAt < DISCOVERY_CACHE_TTL_MS && !runtime.skipCache) {
    return cachedApps
  }

  const env = runtime.env || process.env
  let readShortcutLink = runtime.readShortcutLink
  if (!readShortcutLink) {
    try {
      const electron = require('electron')
      readShortcutLink = electron?.shell?.readShortcutLink?.bind(electron.shell)
    } catch {
      readShortcutLink = null
    }
  }

  const shortcutItems = []
  const shortcutRoots = [
    env.ProgramData && path.join(env.ProgramData, 'Microsoft', 'Windows', 'Start Menu', 'Programs'),
    env.APPDATA && path.join(env.APPDATA, 'Microsoft', 'Windows', 'Start Menu', 'Programs'),
    env.USERPROFILE && path.join(env.USERPROFILE, 'Desktop'),
    env.PUBLIC && path.join(env.PUBLIC, 'Desktop'),
  ].filter(Boolean)

  await Promise.all(
    shortcutRoots.map((root) => scanDirectoryShortcuts(root, shortcutItems, readShortcutLink)),
  )

  const [startApps, appPaths, aliases] = await Promise.all([
    fetchStartApps(runtime),
    fetchRegistryAppPaths(runtime),
    scanWindowsAppsAliases(env),
  ])

  const merged = mergeDiscoveredApps([
    appPaths,
    shortcutItems,
    startApps,
    aliases,
    builtinWindowsApps(env),
  ])

  if (!runtime.skipCache) {
    cachedApps = merged
    cachedAt = now
  }
  return merged
}

function damerauLevenshtein(a, b) {
  const s = String(a || '')
  const t = String(b || '')
  const m = s.length
  const n = t.length
  if (!m) return n
  if (!n) return m
  const dp = Array.from({ length: m + 1 }, () => new Array(n + 1).fill(0))
  for (let i = 0; i <= m; i += 1) dp[i][0] = i
  for (let j = 0; j <= n; j += 1) dp[0][j] = j
  for (let i = 1; i <= m; i += 1) {
    for (let j = 1; j <= n; j += 1) {
      const cost = s[i - 1] === t[j - 1] ? 0 : 1
      let val = Math.min(dp[i - 1][j] + 1, dp[i][j - 1] + 1, dp[i - 1][j - 1] + cost)
      if (i > 1 && j > 1 && s[i - 1] === t[j - 2] && s[i - 2] === t[j - 1]) {
        val = Math.min(val, dp[i - 2][j - 2] + 1)
      }
      dp[i][j] = val
    }
  }
  return dp[m][n]
}

function queryVariants(query) {
  const cleaned = cleanTargetQuery(query)
  if (!cleaned) return []
  const variants = new Set([cleaned])
  for (const synonym of APP_SYNONYMS[cleaned] || []) {
    variants.add(normalizeAppToken(synonym))
  }
  if (cleaned === 'vs code') variants.add('visual studio code')
  return [...variants].filter(Boolean)
}

function scoreAppMatch(query, candidate) {
  const variants = queryVariants(query)
  if (!variants.length) return 0
  const name = candidate.normalizedName || normalizeAppToken(candidate.name)
  const nameCompact = name.replace(/\s+/g, '')
  const exeStem = candidate.executablePath
    ? normalizeAppToken(path.basename(candidate.executablePath, path.extname(candidate.executablePath)))
    : ''
  const exeCompact = exeStem.replace(/\s+/g, '')

  let best = 0
  for (const variant of variants) {
    if (name === variant || (exeStem && exeStem === variant)) {
      best = Math.max(best, 1000)
      continue
    }
    if (variant.length >= 2 && (name.startsWith(`${variant} `) || name === variant)) {
      best = Math.max(best, 850)
      continue
    }
    const tokens = name.split(' ')
    const variantTokens = variant.split(' ')
    const allTokensPresent = variantTokens.every((vt) => tokens.includes(vt))
    if (allTokensPresent) {
      // Favor concise exact-concept matches (e.g. "Word" > "Word Web App", "Google Chrome" > "Chrome Helper")
      const lengthPenalty = Math.max(0, (tokens.length - variantTokens.length) * 35)
      best = Math.max(best, 780 - lengthPenalty)
      continue
    }
    if (variant.length >= 4 && name.includes(variant)) {
      best = Math.max(best, 520 - Math.max(0, name.length - variant.length))
    }
    const variantCompact = variant.replace(/\s+/g, '')
    if (exeStem && variant.length >= 3 && exeCompact === variantCompact) {
      best = Math.max(best, 880)
      continue
    }
    // Bounded typo/phonetic matching for natural voice transcription variations
    if (variantCompact.length >= 5) {
      const targets = [nameCompact, ...(exeCompact ? [exeCompact] : []), ...tokens.filter((t) => t.length >= 5)]
      for (const t of targets) {
        const maxDist = Math.min(2, Math.floor(Math.min(variantCompact.length, t.length) / 3))
        if (Math.abs(variantCompact.length - t.length) > maxDist) continue
        const dist = damerauLevenshtein(variantCompact, t)
        if (dist <= maxDist) {
          best = Math.max(best, 640 - dist * 80)
        }
      }
    }
  }
  return best
}

function resolveInstalledApplication(query, apps = [], { minScore = 450 } = {}) {
  if (!query || isBlockedShellTarget(query)) return null
  let bestMatch = null
  let bestScore = 0
  for (const candidate of apps) {
    if (isBlockedShellTarget(candidate.name) || isBlockedShellTarget(candidate.executablePath)) continue
    const score = scoreAppMatch(query, candidate)
    if (score > bestScore) {
      bestScore = score
      bestMatch = candidate
    }
  }
  return bestScore >= minScore ? bestMatch : null
}

function spawnDetached(bin, args = [], spawnProcess = spawn) {
  return new Promise((resolve, reject) => {
    let settled = false
    const child = spawnProcess(bin, args, {
      detached: true,
      shell: false,
      stdio: 'ignore',
      windowsHide: true,
    })
    child.once('error', (err) => {
      if (settled) return
      settled = true
      reject(new Error(`Failed to launch "${path.basename(bin)}": ${err.message}`))
    })
    child.once('exit', (code) => {
      if (settled) return
      if (typeof code === 'number' && code !== 0) {
        settled = true
        reject(new Error(`"${path.basename(bin)}" exited immediately with status code ${code}.`))
      }
    })
    child.once('spawn', () => {
      // Wait briefly to catch immediate startup failures on binary invocation
      setTimeout(() => {
        if (settled) return
        settled = true
        try { child.unref() } catch {}
        resolve({ spawned: true, pid: child.pid || null })
      }, 150)
    })
  })
}

async function inspectRunningWindows(runtime = {}) {
  const exec = runtime.execFileImpl || execFile
  if (process.platform !== 'win32' && !runtime.execFileImpl) return []
  return new Promise((resolve) => {
    exec(
      'powershell.exe',
      [
        '-NoProfile',
        '-NonInteractive',
        '-Command',
        '[Console]::OutputEncoding=[System.Text.Encoding]::UTF8; Get-Process | Where-Object { $_.MainWindowTitle } | Select-Object -First 40 ProcessName,Id,MainWindowTitle | ConvertTo-Json -Compress',
      ],
      { timeout: 3500, windowsHide: true, maxBuffer: 512 * 1024 },
      (err, stdout) => {
        if (err || !stdout) return resolve([])
        try {
          const parsed = JSON.parse(String(stdout).trim())
          const rows = Array.isArray(parsed) ? parsed : (parsed ? [parsed] : [])
          resolve(rows
            .filter((r) => r?.ProcessName && r?.MainWindowTitle)
            .map((r) => ({
              processName: String(r.ProcessName),
              pid: Number.isFinite(Number(r.Id)) ? Number(r.Id) : null,
              title: String(r.MainWindowTitle).slice(0, 160),
            })))
        } catch {
          resolve([])
        }
      },
    )
  })
}

async function launchDiscoveredApp(app, { url = null, shellApi, runtime = {} }) {
  const spawnProcess = runtime.spawnProcess || spawn
  const cleanUrl = url && isValidHttpsUrl(url) ? url : null

  if (cleanUrl && app.executablePath && fs.existsSync(app.executablePath)) {
    const result = await spawnDetached(app.executablePath, [cleanUrl], spawnProcess)
    return {
      executed: true,
      verified: true,
      launchedAs: 'application_with_url',
      application: app.name,
      url: cleanUrl,
      pid: result.pid,
      label: `${app.name} (${cleanUrl})`,
    }
  }

  if (app.executablePath && fs.existsSync(app.executablePath)) {
    const err = await shellApi.openPath(app.executablePath)
    if (err) throw new Error(`Windows could not open ${app.name}: ${err}`)
    return {
      executed: true,
      verified: true,
      launchedAs: 'application',
      application: app.name,
      executablePath: app.executablePath,
      label: app.name,
    }
  }

  if (app.shortcutPath && fs.existsSync(app.shortcutPath)) {
    const err = await shellApi.openPath(app.shortcutPath)
    if (err) throw new Error(`Windows could not open ${app.name}: ${err}`)
    return {
      executed: true,
      verified: true,
      launchedAs: 'application',
      application: app.name,
      shortcutPath: app.shortcutPath,
      label: app.name,
    }
  }

  if (app.appId) {
    const result = await spawnDetached('explorer.exe', [`shell:AppsFolder\\${app.appId}`], spawnProcess)
    return {
      executed: true,
      verified: true,
      launchedAs: 'application',
      application: app.name,
      appId: app.appId,
      pid: result.pid,
      label: app.name,
    }
  }

  if (app.uri) {
    const scheme = app.uri.replace(/:.*$/, '')
    const registered = runtime.skipRegistryCheck ? true : await isUriProtocolRegistered(scheme, runtime)
    if (!registered) {
      throw new Error(`${app.name} URI handler (${scheme}:) is not registered on this Windows PC.`)
    }
    await shellApi.openExternal(app.uri, { activate: true, logUsage: false })
    return {
      executed: true,
      verified: true,
      launchedAs: 'application',
      application: app.name,
      uri: app.uri,
      label: app.name,
    }
  }

  throw new Error(`No verified launch target was found for ${app.name}.`)
}

/**
 * Resolves and launches any legitimate installed Windows application or falls back to
 * an official HTTPS website in the user's default browser when appropriate.
 */
async function launchApplicationOrWebsite(request = {}, shellApi, runtime = {}) {
  if (!shellApi || typeof shellApi.openExternal !== 'function' || typeof shellApi.openPath !== 'function') {
    throw new Error('Desktop shell launcher is unavailable.')
  }

  const target = String(request.application || request.target || request.displayName || '').trim()
  const targetUrl = request.url && isValidHttpsUrl(request.url) ? request.url : null
  const fallbackUrl = request.fallbackUrl && isValidHttpsUrl(request.fallbackUrl) ? request.fallbackUrl : null
  const requestedBrowser = String(request.browser || '').trim()

  if (isBlockedShellTarget(target) || isBlockedShellTarget(requestedBrowser)) {
    throw new Error('Arbitrary shell or administrative executables cannot be launched automatically for security.')
  }

  // Opening default browser explicitly with or without a URL
  if (/^(?:default\s+)?browser$/i.test(target) && !requestedBrowser) {
    const dest = targetUrl || fallbackUrl || 'https://www.google.com/'
    await shellApi.openExternal(dest, { activate: true, logUsage: false })
    return {
      executed: true,
      verified: true,
      launchedAs: 'website',
      application: 'browser',
      url: dest,
      label: dest === 'https://www.google.com/' ? 'your default browser' : dest,
    }
  }

  const apps = Array.isArray(runtime.discoveredApps)
    ? runtime.discoveredApps
    : await discoverWindowsApplications({ runtime })

  // If a specific browser + URL was requested (e.g. Chrome + URL), prefer that installed browser first
  if (requestedBrowser && targetUrl) {
    const browserApp = resolveInstalledApplication(requestedBrowser, apps)
    if (browserApp?.executablePath) {
      return launchDiscoveredApp(browserApp, { url: targetUrl, shellApi, runtime })
    }
    await shellApi.openExternal(targetUrl, { activate: true, logUsage: false })
    return {
      executed: true,
      verified: true,
      launchedAs: 'website',
      url: targetUrl,
      label: targetUrl,
    }
  }

  if (target) {
    const matchThreshold = fallbackUrl ? 900 : 450
    let matched = resolveInstalledApplication(target, apps, { minScore: matchThreshold })
    if (!matched && !runtime.discoveredApps) {
      // Refresh Start Menu / Store index once on miss in case an app was newly installed
      const freshApps = await discoverWindowsApplications({ forceRefresh: true, runtime })
      matched = resolveInstalledApplication(target, freshApps, { minScore: matchThreshold })
    }

    if (matched) {
      try {
        return await launchDiscoveredApp(matched, { url: targetUrl, shellApi, runtime })
      } catch (launchErr) {
        if (fallbackUrl) {
          await shellApi.openExternal(fallbackUrl, { activate: true, logUsage: false })
          return {
            executed: true,
            verified: true,
            launchedAs: 'website',
            application: target,
            url: fallbackUrl,
            label: `${request.displayName || target} (${fallbackUrl})`,
          }
        }
        throw launchErr
      }
    }
  }

  const siteToOpen = targetUrl || fallbackUrl
  if (siteToOpen) {
    await shellApi.openExternal(siteToOpen, { activate: true, logUsage: false })
    return {
      executed: true,
      verified: true,
      launchedAs: 'website',
      application: target || 'browser',
      url: siteToOpen,
      label: `${request.displayName || target || siteToOpen}`,
    }
  }

  throw new Error(
    `Could not find "${target || 'that application'}" installed on this Windows PC, and no official website URL was resolved.`,
  )
}

function clearDiscoveryCache() {
  cachedApps = null
  cachedAt = 0
}

module.exports = {
  BLOCKED_SHELL_NAMES,
  cleanTargetQuery,
  clearDiscoveryCache,
  discoverWindowsApplications,
  inspectRunningWindows,
  isBlockedShellTarget,
  isSafeUriScheme,
  isUriProtocolRegistered,
  isValidHttpsUrl,
  launchApplicationOrWebsite,
  normalizeAppToken,
  resolveInstalledApplication,
  scoreAppMatch,
}
