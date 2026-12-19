const path = require('node:path')
const fs = require('node:fs')
const fsp = require('node:fs/promises')
const { spawn } = require('node:child_process')
const {
  isBlockedShellTarget,
  launchApplicationOrWebsite,
} = require('./universalLauncher.cjs')

const MAX_READ_BYTES = 512 * 1024
const MAX_DOWNLOAD_BYTES = 25 * 1024 * 1024
const MAX_SEARCH_RESULTS = 100
const COMMAND_TIMEOUT_MS = 30_000

const BLOCKED_PATH_SEGMENTS = new Set([
  '.ssh',
  '.gnupg',
  '.aws',
  'windows',
  'system32',
  'program files',
  'program files (x86)',
])

const BLOCKED_FILENAME_PATTERNS = [
  /^\.env(?:\..+)?$/i,
  /\.pem$/i,
  /\.key$/i,
  /\.pfx$/i,
  /\.p12$/i,
  /^id_(?:rsa|ed25519|ecdsa)/i,
  /^credentials(?:\.json)?$/i,
]

const ALLOWED_CLOSABLE_PROCESSES = Object.freeze({
  notepad: 'notepad.exe',
  calculator: 'CalculatorApp.exe',
  vscode: 'Code.exe',
})

const SAFE_DEV_COMMANDS = Object.freeze([
  { id: 'git status', bin: 'git', args: ['status', '--short'] },
  { id: 'git diff', bin: 'git', args: ['diff', '--stat'] },
  { id: 'git log', bin: 'git', args: ['log', '-n', '10', '--oneline'] },
  { id: 'npm test', bin: process.platform === 'win32' ? 'npm.cmd' : 'npm', args: ['test'] },
  { id: 'npm run build', bin: process.platform === 'win32' ? 'npm.cmd' : 'npm', args: ['run', 'build'] },
  { id: 'npm run lint', bin: process.platform === 'win32' ? 'npm.cmd' : 'npm', args: ['run', 'lint'] },
  { id: 'pytest', bin: 'pytest', args: [] },
  { id: 'node --version', bin: 'node', args: ['--version'] },
  { id: 'python --version', bin: 'python', args: ['--version'] },
])

function canonicalExistingOrParent(targetPath) {
  const resolved = path.resolve(String(targetPath || ''))
  if (fs.existsSync(resolved)) {
    return fs.realpathSync(resolved)
  }
  const missingParts = []
  let cursor = resolved
  while (!fs.existsSync(cursor)) {
    const parent = path.dirname(cursor)
    if (parent === cursor) break
    missingParts.unshift(path.basename(cursor))
    cursor = parent
  }
  const realBase = fs.existsSync(cursor) ? fs.realpathSync(cursor) : cursor
  return path.join(realBase, ...missingParts)
}

function isWithinRoot(candidate, root) {
  const rel = path.relative(root, candidate)
  return rel === '' || (!rel.startsWith('..') && !path.isAbsolute(rel))
}

function assertNotSensitivePath(resolvedPath) {
  const parts = resolvedPath.split(path.sep).filter(Boolean)
  for (const part of parts) {
    if (BLOCKED_PATH_SEGMENTS.has(part.toLowerCase())) {
      throw new Error(`Access to protected path segment "${part}" is blocked for security.`)
    }
  }
  const baseName = path.basename(resolvedPath)
  if (BLOCKED_FILENAME_PATTERNS.some((pattern) => pattern.test(baseName))) {
    throw new Error(`Access to sensitive file "${baseName}" is blocked for security.`)
  }
}

function assertTrustedPath(targetPath, trustedFolders = []) {
  if (!targetPath || typeof targetPath !== 'string' || targetPath.includes('\0')) {
    throw new Error('A valid file or folder path is required.')
  }
  const validRoots = (Array.isArray(trustedFolders) ? trustedFolders : [])
    .filter((f) => typeof f === 'string' && f.trim())
    .map((f) => canonicalExistingOrParent(f))
  if (!validRoots.length) {
    throw new Error('No trusted folders are configured. Add a folder in Settings -> Trusted Folders first.')
  }
  const canonicalTarget = canonicalExistingOrParent(targetPath)
  assertNotSensitivePath(canonicalTarget)
  const allowed = validRoots.some((root) => isWithinRoot(canonicalTarget, root))
  if (!allowed) {
    throw new Error(`Path "${targetPath}" is outside your trusted folders.`)
  }
  return canonicalTarget
}

function matchSafeCommand(commandText) {
  const normalized = String(commandText || '').trim().replace(/\s+/g, ' ').toLowerCase()
  const matched = SAFE_DEV_COMMANDS.find((cmd) => cmd.id === normalized)
  if (!matched) {
    throw new Error(
      `Command "${commandText}" is not in the safe developer allowlist. Allowed: ${SAFE_DEV_COMMANDS.map((c) => c.id).join(', ')}`,
    )
  }
  return matched
}

function findVscodeExecutable(env = process.env, fileExists = fs.existsSync) {
  const candidates = [
    env.LOCALAPPDATA && path.win32.join(env.LOCALAPPDATA, 'Programs', 'Microsoft VS Code', 'bin', 'code.cmd'),
    env.ProgramFiles && path.win32.join(env.ProgramFiles, 'Microsoft VS Code', 'bin', 'code.cmd'),
    'code',
  ].filter(Boolean)
  return candidates.find((c) => c === 'code' || fileExists(c)) || 'code'
}

const activeRuns = new Map()

function cancelAgentRun(runId) {
  const entry = activeRuns.get(runId)
  if (!entry) return false
  entry.abortController.abort()
  return true
}

async function runProjectCommand(commandText, cwd, abortSignal) {
  const spec = matchSafeCommand(commandText)
  return new Promise((resolve, reject) => {
    const child = spawn(spec.bin, spec.args, {
      cwd,
      shell: false,
      windowsHide: true,
      signal: abortSignal,
    })
    let stdout = ''
    let stderr = ''
    const timer = setTimeout(() => {
      try { child.kill() } catch {}
      reject(new Error(`Command “${spec.id}” timed out after ${Math.round(COMMAND_TIMEOUT_MS / 1000)}s.`))
    }, COMMAND_TIMEOUT_MS)

    child.stdout?.on('data', (chunk) => {
      if (stdout.length < 32_000) stdout += chunk.toString('utf8')
    })
    child.stderr?.on('data', (chunk) => {
      if (stderr.length < 16_000) stderr += chunk.toString('utf8')
    })
    child.on('error', (err) => {
      clearTimeout(timer)
      if (err.name === 'AbortError') reject(new Error('Operation cancelled by user.'))
      else reject(new Error(`Command failed to start: ${err.message}`))
    })
    child.on('close', (code) => {
      clearTimeout(timer)
      resolve({
        exitCode: Number.isInteger(code) ? code : 1,
        stdout: stdout.trim(),
        stderr: stderr.trim(),
        command: spec.id,
        cwd,
      })
    })
  })
}

async function searchDirectory(dirPath, query, results = [], depth = 0, abortSignal = null) {
  if (abortSignal?.aborted) throw new Error('Operation cancelled by user.')
  if (depth > 5 || results.length >= MAX_SEARCH_RESULTS) return results
  const entries = await fsp.readdir(dirPath, { withFileTypes: true }).catch(() => [])
  const needle = String(query || '').toLowerCase()
  for (const entry of entries) {
    if (abortSignal?.aborted) throw new Error('Operation cancelled by user.')
    if (results.length >= MAX_SEARCH_RESULTS) break
    if (['node_modules', '.git', '.venv', 'dist', 'release'].includes(entry.name)) continue
    const full = path.join(dirPath, entry.name)
    if (BLOCKED_FILENAME_PATTERNS.some((p) => p.test(entry.name))) continue
    if (!needle || entry.name.toLowerCase().includes(needle)) {
      results.push({
        name: entry.name,
        path: full,
        kind: entry.isDirectory() ? 'directory' : 'file',
      })
    }
    if (entry.isDirectory()) {
      await searchDirectory(full, query, results, depth + 1, abortSignal)
    }
  }
  return results
}

async function openOfficeOrDesktopApp(application, shellApi) {
  const uris = {
    browser: 'https://www.google.com/',
    settings: 'ms-settings:',
    vscode: 'vscode://',
    outlook: 'ms-outlook:',
    word: 'ms-word:',
    excel: 'ms-excel:',
    powerpoint: 'ms-powerpoint:',
  }
  if (uris[application]) {
    await shellApi.openExternal(uris[application], { activate: true, logUsage: false })
    return { opened: application }
  }
  throw new Error(`Unsupported application "${application}"`)
}

async function organizeTrustedFolder(dirPath, abortSignal) {
  const categoryMap = new Map([
    ['.pdf', 'Documents'], ['.doc', 'Documents'], ['.docx', 'Documents'], ['.txt', 'Documents'], ['.md', 'Documents'],
    ['.xlsx', 'Documents'], ['.xls', 'Documents'], ['.csv', 'Documents'], ['.pptx', 'Documents'], ['.ppt', 'Documents'],
    ['.png', 'Images'], ['.jpg', 'Images'], ['.jpeg', 'Images'], ['.webp', 'Images'], ['.gif', 'Images'], ['.svg', 'Images'],
    ['.mp3', 'Audio'], ['.wav', 'Audio'], ['.m4a', 'Audio'], ['.flac', 'Audio'], ['.ogg', 'Audio'],
    ['.mp4', 'Video'], ['.mkv', 'Video'], ['.mov', 'Video'], ['.webm', 'Video'],
    ['.zip', 'Archives'], ['.rar', 'Archives'], ['.7z', 'Archives'], ['.tar', 'Archives'], ['.gz', 'Archives'],
    ['.js', 'Code'], ['.jsx', 'Code'], ['.ts', 'Code'], ['.tsx', 'Code'], ['.py', 'Code'], ['.json', 'Code'], ['.html', 'Code'], ['.css', 'Code'],
  ])
  const entries = await fsp.readdir(dirPath, { withFileTypes: true })
  const counts = {}
  let movedCount = 0
  for (const entry of entries) {
    if (abortSignal?.aborted) throw new Error('Operation cancelled by user.')
    if (!entry.isFile()) continue
    if (entry.name.startsWith('.') || BLOCKED_FILENAME_PATTERNS.some((p) => p.test(entry.name))) continue
    const ext = path.extname(entry.name).toLowerCase()
    const folderName = categoryMap.get(ext) || 'Other'
    const destFolder = path.join(dirPath, folderName)
    await fsp.mkdir(destFolder, { recursive: true })
    const srcPath = path.join(dirPath, entry.name)
    let destPath = path.join(destFolder, entry.name)
    if (fs.existsSync(destPath)) {
      const stem = path.basename(entry.name, ext)
      destPath = path.join(destFolder, `${stem}-${Date.now()}${ext}`)
    }
    await fsp.rename(srcPath, destPath)
    counts[folderName] = (counts[folderName] || 0) + 1
    movedCount += 1
  }
  return { movedCount, categories: counts }
}

async function diagnoseProjectErrors(dirPath, commandText = 'git status', abortSignal) {
  const pkgPath = path.join(dirPath, 'package.json')
  let packageName = null
  let scripts = []
  if (fs.existsSync(pkgPath)) {
    try {
      const pkg = JSON.parse(await fsp.readFile(pkgPath, 'utf8'))
      packageName = pkg?.name || null
      scripts = Object.keys(pkg?.scripts || {}).slice(0, 12)
    } catch {
      packageName = 'unreadable package.json'
    }
  }
  const cmdResult = await runProjectCommand(commandText || 'git status', dirPath, abortSignal)
  return {
    packageName,
    scripts,
    ...cmdResult,
  }
}

async function executeAgentStep(step, context = {}, emitProgress = () => {}) {
  const runId = step?.runId || `run-${Date.now()}-${Math.random().toString(16).slice(2, 8)}`
  const abortController = new AbortController()
  activeRuns.set(runId, { abortController })
  const trustedFolders = context.trustedFolders || []
  const shellApi = context.shellApi
  const type = String(step?.type || '').toUpperCase()

  const progress = (stage, percent, detail = '') => {
    emitProgress({ runId, type, stage, percent, detail })
  }

  try {
    progress('validating', 15, 'Checking permissions and path scope')

    if (type === 'LIST_DIRECTORY') {
      const safeDir = assertTrustedPath(step.path, trustedFolders)
      progress('executing', 60, `Listing ${safeDir}`)
      const entries = await fsp.readdir(safeDir, { withFileTypes: true })
      const items = await Promise.all(entries.slice(0, 200).map(async (entry) => {
        const full = path.join(safeDir, entry.name)
        const stat = await fsp.stat(full).catch(() => null)
        return {
          name: entry.name,
          path: full,
          kind: entry.isDirectory() ? 'directory' : 'file',
          size: stat?.size || 0,
          modifiedAt: stat?.mtime?.toISOString() || null,
        }
      }))
      progress('completed', 100, `Listed ${items.length} items`)
      return { executed: true, runId, type, path: safeDir, items }
    }

    if (type === 'SEARCH_FILES') {
      const safeDir = assertTrustedPath(step.path, trustedFolders)
      progress('executing', 55, `Searching in ${safeDir}`)
      const matches = await searchDirectory(safeDir, step.query || '', [], 0, abortController.signal)
      progress('completed', 100, `Found ${matches.length} match(es)`)
      return { executed: true, runId, type, path: safeDir, matches }
    }

    if (type === 'READ_FILE') {
      const safeFile = assertTrustedPath(step.path, trustedFolders)
      const stat = await fsp.stat(safeFile)
      if (!stat.isFile()) throw new Error('Target is not a file.')
      if (stat.size > MAX_READ_BYTES) throw new Error('File exceeds 512 KB read limit.')
      progress('executing', 65, `Reading ${path.basename(safeFile)}`)
      const content = await fsp.readFile(safeFile, 'utf8')
      progress('completed', 100, 'File read completed')
      return { executed: true, runId, type, path: safeFile, content, size: stat.size }
    }

    if (type === 'CREATE_FOLDER') {
      const safeDir = assertTrustedPath(step.path, trustedFolders)
      progress('executing', 60, `Creating folder ${safeDir}`)
      await fsp.mkdir(safeDir, { recursive: true })
      progress('completed', 100, 'Folder created')
      return { executed: true, runId, type, path: safeDir }
    }

    if (type === 'CREATE_FILE' || type === 'EDIT_FILE') {
      const safeFile = assertTrustedPath(step.path, trustedFolders)
      progress('executing', 60, `Writing ${path.basename(safeFile)}`)
      await fsp.mkdir(path.dirname(safeFile), { recursive: true })
      await fsp.writeFile(safeFile, String(step.content ?? ''), 'utf8')
      progress('completed', 100, 'File saved')
      return { executed: true, runId, type, path: safeFile, bytes: Buffer.byteLength(String(step.content ?? ''), 'utf8') }
    }

    if (type === 'RENAME_FILE' || type === 'MOVE_FILE') {
      const safeSrc = assertTrustedPath(step.path, trustedFolders)
      const safeDest = assertTrustedPath(step.destinationPath, trustedFolders)
      progress('executing', 60, `Moving to ${path.basename(safeDest)}`)
      await fsp.mkdir(path.dirname(safeDest), { recursive: true })
      await fsp.rename(safeSrc, safeDest)
      progress('completed', 100, 'Move/rename complete')
      return { executed: true, runId, type, path: safeSrc, destinationPath: safeDest }
    }

    if (type === 'COPY_FILE') {
      const safeSrc = assertTrustedPath(step.path, trustedFolders)
      const safeDest = assertTrustedPath(step.destinationPath, trustedFolders)
      progress('executing', 60, `Copying to ${path.basename(safeDest)}`)
      await fsp.mkdir(path.dirname(safeDest), { recursive: true })
      await fsp.copyFile(safeSrc, safeDest)
      progress('completed', 100, 'File copied')
      return { executed: true, runId, type, path: safeSrc, destinationPath: safeDest }
    }

    if (type === 'DELETE_FILE') {
      const safeTarget = assertTrustedPath(step.path, trustedFolders)
      if (!shellApi || typeof shellApi.trashItem !== 'function') {
        throw new Error('Safe Recycle Bin deletion is unavailable in this environment.')
      }
      progress('executing', 60, `Moving ${path.basename(safeTarget)} to Recycle Bin`)
      await shellApi.trashItem(safeTarget)
      progress('completed', 100, 'Moved to Recycle Bin')
      return { executed: true, runId, type, path: safeTarget, trashed: true }
    }

    if (type === 'OPEN_FOLDER') {
      const safeDir = assertTrustedPath(step.path, trustedFolders)
      progress('executing', 65, `Opening ${safeDir}`)
      if (step.openInVscode) {
        const bin = findVscodeExecutable()
        await new Promise((resolve, reject) => {
          const child = spawn(bin, [safeDir], { detached: true, shell: false, stdio: 'ignore', windowsHide: true })
          child.once('error', () => reject(new Error('Could not launch VS Code on that folder.')))
          child.once('spawn', () => { child.unref(); resolve() })
        })
      } else {
        if (!shellApi?.openPath) throw new Error('Desktop shell is unavailable.')
        const err = await shellApi.openPath(safeDir)
        if (err) throw new Error(err)
      }
      progress('completed', 100, 'Opened folder')
      return { executed: true, runId, type, path: safeDir }
    }

    if (type === 'OPEN_FILE_PATH') {
      const safeFile = assertTrustedPath(step.path, trustedFolders)
      if (!shellApi?.openPath) throw new Error('Desktop shell is unavailable.')
      progress('executing', 65, `Opening ${path.basename(safeFile)}`)
      const err = await shellApi.openPath(safeFile)
      if (err) throw new Error(err)
      progress('completed', 100, 'Opened file')
      return { executed: true, runId, type, path: safeFile }
    }

    if (type === 'OPEN_URL') {
      const target = new URL(String(step.url || ''))
      if (target.protocol !== 'https:') {
        throw new Error('Only HTTPS URLs may be opened.')
      }
      if (!shellApi?.openExternal) throw new Error('Desktop shell is unavailable.')
      progress('executing', 65, `Opening ${step.label || target.hostname}`)
      const launched = await launchApplicationOrWebsite(
        { url: target.toString(), browser: step.browser, displayName: step.label || target.hostname },
        shellApi,
      )
      progress('completed', 100, `Opened ${step.label || target.hostname}`)
      return { ...launched, executed: true, runId, type, url: target.toString() }
    }

    if (type === 'DOWNLOAD_FILE') {
      const target = new URL(String(step.url || ''))
      if (target.protocol !== 'https:') throw new Error('Only HTTPS downloads are permitted.')
      const destDir = assertTrustedPath(step.destinationFolder || trustedFolders[0], trustedFolders)
      const safeName = path.basename(String(step.fileName || path.basename(target.pathname) || 'download.bin'))
        .replace(/[^a-zA-Z0-9._-]/g, '_')
        .slice(0, 120) || 'download.bin'
      const destFile = assertTrustedPath(path.join(destDir, safeName), trustedFolders)
      progress('executing', 40, `Downloading ${safeName}`)
      const res = await fetch(target.toString(), { signal: abortController.signal })
      if (!res.ok) throw new Error(`Download failed with HTTP ${res.status}`)
      const buf = Buffer.from(await res.arrayBuffer())
      if (buf.length > MAX_DOWNLOAD_BYTES) throw new Error('File exceeds 25 MB download limit.')
      await fsp.writeFile(destFile, buf)
      progress('completed', 100, `Downloaded ${safeName}`)
      return { executed: true, runId, type, path: destFile, bytes: buf.length }
    }

    if (type === 'RUN_PROJECT_COMMAND') {
      const safeDir = assertTrustedPath(step.path, trustedFolders)
      progress('executing', 45, `Running ${step.command}`)
      const cmdResult = await runProjectCommand(step.command, safeDir, abortController.signal)
      progress('completed', 100, `Exited with code ${cmdResult.exitCode}`)
      return { executed: true, runId, type, ...cmdResult }
    }

    if (type === 'ORGANIZE_FOLDER') {
      const safeDir = assertTrustedPath(step.path, trustedFolders)
      progress('executing', 50, `Organizing files in ${safeDir}`)
      const org = await organizeTrustedFolder(safeDir, abortController.signal)
      progress('completed', 100, `Organized ${org.movedCount} file(s)`)
      return { executed: true, runId, type, path: safeDir, ...org }
    }

    if (type === 'DIAGNOSE_ERROR') {
      const safeDir = assertTrustedPath(step.path, trustedFolders)
      progress('executing', 45, `Inspecting project diagnostics in ${safeDir}`)
      const diag = await diagnoseProjectErrors(safeDir, step.command || 'git status', abortController.signal)
      progress('completed', 100, `Diagnostic exit code ${diag.exitCode}`)
      return { executed: true, runId, type, path: safeDir, ...diag }
    }

    if (type === 'CLOSE_APPLICATION') {
      const proc = ALLOWED_CLOSABLE_PROCESSES[String(step.application || '').toLowerCase()]
      if (!proc) throw new Error('Closing this application is not supported or not allowlisted.')
      progress('executing', 60, `Closing ${proc}`)
      if (process.platform === 'win32') {
        await new Promise((resolve, reject) => {
          const child = spawn('taskkill', ['/IM', proc, '/T'], { shell: false, windowsHide: true })
          child.on('close', (code) => (code === 0 ? resolve() : reject(new Error(`${proc} was not running or could not be closed.`))))
          child.on('error', () => reject(new Error('Could not invoke taskkill.')))
        })
      }
      progress('completed', 100, `Closed ${step.application}`)
      return { executed: true, runId, type, application: step.application }
    }

    if (type === 'OPEN_APPLICATION') {
      const targetApp = String(step.application || '').trim()
      if (!targetApp || isBlockedShellTarget(targetApp)) {
        throw new Error('Shell or administrative executables cannot be opened via ordinary application launch.')
      }
      progress('executing', 65, `Launching ${step.displayName || targetApp}`)
      const launched = await launchApplicationOrWebsite(step, shellApi)
      progress('completed', 100, `Launched ${launched.label || step.displayName || targetApp}`)
      return { ...launched, executed: true, runId, type }
    }

    throw new Error(`Unsupported desktop agent operation: ${type}`)
  } finally {
    activeRuns.delete(runId)
  }
}

function getSystemCapabilities() {
  return {
    platform: process.platform,
    vscodeAvailable: Boolean(findVscodeExecutable()),
    universalAppDiscovery: true,
    allowlistedCommands: SAFE_DEV_COMMANDS.map((c) => c.id),
    closableApps: Object.keys(ALLOWED_CLOSABLE_PROCESSES),
    maxReadBytes: MAX_READ_BYTES,
  }
}

module.exports = {
  ALLOWED_CLOSABLE_PROCESSES,
  SAFE_DEV_COMMANDS,
  assertTrustedPath,
  cancelAgentRun,
  executeAgentStep,
  getSystemCapabilities,
  matchSafeCommand,
}
