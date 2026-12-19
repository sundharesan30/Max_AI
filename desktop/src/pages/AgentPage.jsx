import { useCallback, useEffect, useState } from 'react'
import { agentApi } from '../services/agentApi.js'
import { useAppData } from '../context/AppDataContext.jsx'
import {
  discoverDesktopApplications,
  executeApprovedDesktopAction,
  executeDesktopAgentStep,
  getDesktopCapabilities,
  pickTrustedFolder,
} from '../services/desktopService.js'

const QUICK_APPS = [
  { id: 'vscode', label: 'VS Code', hint: 'Code editor' },
  { id: 'browser', label: 'Browser', hint: 'Web browser' },
  { id: 'file_explorer', label: 'File Explorer', hint: 'Windows files' },
  { id: 'notepad', label: 'Notepad', hint: 'Quick notes' },
  { id: 'calculator', label: 'Calculator', hint: 'Calculator' },
  { id: 'outlook', label: 'Outlook', hint: 'Mail & calendar' },
  { id: 'whatsapp', label: 'WhatsApp', hint: 'Desktop messaging' },
  { id: 'settings', label: 'Windows Settings', hint: 'System settings' },
]

export default function AgentPage() {
  const { settings, actions } = useAppData()
  const trustedFolders = Array.isArray(settings.trustedFolders) ? settings.trustedFolders : []

  const [capabilities, setCapabilities] = useState({
    platform: 'unknown',
    vscodeAvailable: false,
    universalAppDiscovery: false,
    allowlistedCommands: [],
    closableApps: [],
  })
  const [discoveredApps, setDiscoveredApps] = useState([])
  const [appFilter, setAppFilter] = useState('')
  const [selectedFolder, setSelectedFolder] = useState('')
  const [currentDir, setCurrentDir] = useState('')
  const [entries, setEntries] = useState([])
  const [searchQuery, setSearchQuery] = useState('')
  const [searchResults, setSearchResults] = useState(null)
  const [previewFile, setPreviewFile] = useState(null)
  const [newItemName, setNewItemName] = useState('')
  const [newFileContent, setNewFileContent] = useState('')
  const [selectedCommand, setSelectedCommand] = useState('git status')
  const [commandOutput, setCommandOutput] = useState(null)
  const [progressInfo, setProgressInfo] = useState(null)
  const [audits, setAudits] = useState([])
  const [busy, setBusy] = useState(false)
  const [errorMessage, setErrorMessage] = useState('')
  const [statusMessage, setStatusMessage] = useState('')

  const loadAudits = useCallback(async () => {
    try {
      const items = await agentApi.listAudit({ limit: 30 })
      setAudits(Array.isArray(items) ? items : [])
    } catch {
      setAudits([])
    }
  }, [])

  useEffect(() => {
    getDesktopCapabilities().then((caps) => {
      setCapabilities(caps)
      if (caps.allowlistedCommands?.length) {
        setSelectedCommand(caps.allowlistedCommands[0])
      }
    })
    discoverDesktopApplications().then((apps) => {
      if (Array.isArray(apps)) setDiscoveredApps(apps)
    }).catch(() => {})
    loadAudits()
  }, [loadAudits])

  useEffect(() => {
    if (!selectedFolder && trustedFolders.length > 0) {
      setSelectedFolder(trustedFolders[0])
      setCurrentDir(trustedFolders[0])
    }
  }, [trustedFolders, selectedFolder])

  useEffect(() => {
    const sub = window.mymateDesktop?.onAgentProgress?.((info) => {
      setProgressInfo(info)
    })
    return () => {
      if (typeof sub === 'function') sub()
    }
  }, [])

  const logAudit = useCallback(
    async (actionType, summary, riskLevel = 'LOW', status = 'EXECUTED', result = null, errorMsg = null, target = null) => {
      try {
        await agentApi.recordAudit({
          actionType,
          target: target ? String(target).slice(0, 500) : null,
          riskLevel,
          status,
          payload: result && typeof result === 'object' ? result : {},
          resultSummary: summary ? String(summary).slice(0, 1000) : null,
          error: errorMsg ? String(errorMsg).slice(0, 1000) : null,
        })
        await loadAudits()
      } catch {
        // Keep desktop operation non-blocking if audit endpoint is offline
      }
    },
    [loadAudits],
  )

  const listDirectory = useCallback(
    async (dirPath) => {
      if (!dirPath) return
      setBusy(true)
      setErrorMessage('')
      setSearchResults(null)
      try {
        const res = await executeDesktopAgentStep({ type: 'LIST_DIRECTORY', path: dirPath }, trustedFolders)
        setCurrentDir(res.path || dirPath)
        setEntries(res.items || [])
      } catch (err) {
        setErrorMessage(err?.message || 'Unable to list directory.')
      } finally {
        setBusy(false)
      }
    },
    [trustedFolders],
  )

  useEffect(() => {
    if (currentDir && trustedFolders.length > 0) {
      listDirectory(currentDir)
    }
  }, [currentDir, listDirectory, trustedFolders.length])

  const handleAddTrustedFolder = async () => {
    const picked = await pickTrustedFolder()
    if (!picked) return
    if (!trustedFolders.includes(picked)) {
      actions.updateSettings({ trustedFolders: [...trustedFolders, picked] })
    }
    setSelectedFolder(picked)
    setCurrentDir(picked)
    setStatusMessage(`Authorized trusted folder: ${picked}`)
  }

  const handleLaunchApp = async (appId, label) => {
    setErrorMessage('')
    setStatusMessage('')
    try {
      const res = await executeApprovedDesktopAction({ type: 'OPEN_APPLICATION', application: appId }, settings)
      if (!res?.executed) {
        throw new Error(res?.error || `Could not launch ${label}.`)
      }
      setStatusMessage(`Launched ${label}.`)
      await logAudit('OPEN_APPLICATION', `Launched ${label}`, 'LOW', 'EXECUTED', res, null, appId)
    } catch (err) {
      const msg = err?.message || `Unable to launch ${label}.`
      setErrorMessage(msg)
      await logAudit('OPEN_APPLICATION', `Failed to launch ${label}`, 'LOW', 'FAILED', null, msg, appId)
    }
  }

  const handleOpenFolderAction = async (openInVscode = false) => {
    const target = currentDir || selectedFolder
    if (!target) return
    setErrorMessage('')
    try {
      const res = await executeDesktopAgentStep({ type: 'OPEN_FOLDER', path: target, openInVscode }, trustedFolders)
      const label = openInVscode ? 'Opened folder in VS Code' : 'Opened folder in Explorer'
      setStatusMessage(`${label}: ${target}`)
      await logAudit('OPEN_FOLDER', label, 'LOW', 'EXECUTED', res, null, target)
    } catch (err) {
      setErrorMessage(err?.message || 'Unable to open folder.')
    }
  }

  const handleSearchFiles = async (event) => {
    event.preventDefault()
    const base = currentDir || selectedFolder
    if (!base || !searchQuery.trim()) return
    setBusy(true)
    setErrorMessage('')
    try {
      const res = await executeDesktopAgentStep(
        { type: 'SEARCH_FILES', path: base, query: searchQuery.trim() },
        trustedFolders,
      )
      setSearchResults(res.matches || [])
    } catch (err) {
      setErrorMessage(err?.message || 'File search failed.')
    } finally {
      setBusy(false)
    }
  }

  const handleReadFile = async (filePath) => {
    setBusy(true)
    setErrorMessage('')
    try {
      const res = await executeDesktopAgentStep({ type: 'READ_FILE', path: filePath }, trustedFolders)
      setPreviewFile({ path: res.path, content: res.content, size: res.size })
      await logAudit('READ_FILE', `Read ${filePath}`, 'LOW', 'EXECUTED', { size: res.size }, null, filePath)
    } catch (err) {
      setErrorMessage(err?.message || 'Unable to read file.')
    } finally {
      setBusy(false)
    }
  }

  const handleOpenFileAssociated = async (filePath) => {
    setErrorMessage('')
    try {
      await executeDesktopAgentStep({ type: 'OPEN_FILE_PATH', path: filePath }, trustedFolders)
      await logAudit('OPEN_FILE_PATH', `Opened ${filePath}`, 'LOW', 'EXECUTED', null, null, filePath)
    } catch (err) {
      setErrorMessage(err?.message || 'Unable to open file.')
    }
  }

  const handleCreateFolder = async () => {
    const base = currentDir || selectedFolder
    const name = newItemName.trim()
    if (!base || !name) return
    const targetPath = `${base.replace(/[\\/]$/, '')}\\${name}`
    setBusy(true)
    setErrorMessage('')
    try {
      const res = await executeDesktopAgentStep({ type: 'CREATE_FOLDER', path: targetPath }, trustedFolders)
      setNewItemName('')
      setStatusMessage(`Created folder ${name}.`)
      await logAudit('CREATE_FOLDER', `Created folder ${targetPath}`, 'MEDIUM', 'EXECUTED', res, null, targetPath)
      await listDirectory(base)
    } catch (err) {
      setErrorMessage(err?.message || 'Unable to create folder.')
    } finally {
      setBusy(false)
    }
  }

  const handleCreateFile = async () => {
    const base = currentDir || selectedFolder
    const name = newItemName.trim()
    if (!base || !name) return
    const targetPath = `${base.replace(/[\\/]$/, '')}\\${name}`
    setBusy(true)
    setErrorMessage('')
    try {
      const res = await executeDesktopAgentStep(
        { type: 'CREATE_FILE', path: targetPath, content: newFileContent },
        trustedFolders,
      )
      setNewItemName('')
      setNewFileContent('')
      setStatusMessage(`Saved file ${name}.`)
      await logAudit('CREATE_FILE', `Created file ${targetPath}`, 'MEDIUM', 'EXECUTED', res, null, targetPath)
      await listDirectory(base)
    } catch (err) {
      setErrorMessage(err?.message || 'Unable to create file.')
    } finally {
      setBusy(false)
    }
  }

  const handleTrashFile = async (targetPath, name) => {
    const confirmed = window.confirm?.(`Move "${name}" to Recycle Bin?`)
    if (!confirmed) return
    setBusy(true)
    setErrorMessage('')
    try {
      const res = await executeDesktopAgentStep({ type: 'DELETE_FILE', path: targetPath }, trustedFolders)
      setStatusMessage(`Moved "${name}" to Recycle Bin.`)
      await logAudit('DELETE_FILE', `Moved ${targetPath} to Recycle Bin`, 'HIGH', 'EXECUTED', res, null, targetPath)
      await listDirectory(currentDir || selectedFolder)
    } catch (err) {
      setErrorMessage(err?.message || 'Unable to move item to Recycle Bin.')
    } finally {
      setBusy(false)
    }
  }

  const handleRunCommand = async () => {
    const cwd = currentDir || selectedFolder
    if (!cwd || !selectedCommand) return
    setBusy(true)
    setErrorMessage('')
    setCommandOutput(null)
    try {
      const res = await executeDesktopAgentStep(
        { type: 'RUN_PROJECT_COMMAND', path: cwd, command: selectedCommand },
        trustedFolders,
      )
      setCommandOutput(res)
      await logAudit(
        'RUN_PROJECT_COMMAND',
        `Ran "${selectedCommand}" in ${cwd}`,
        'MEDIUM',
        res.exitCode === 0 ? 'EXECUTED' : 'FAILED',
        { exitCode: res.exitCode },
        null,
        cwd,
      )
    } catch (err) {
      const msg = err?.message || 'Command failed.'
      setErrorMessage(msg)
      await logAudit('RUN_PROJECT_COMMAND', `Failed "${selectedCommand}"`, 'MEDIUM', 'FAILED', null, msg, cwd)
    } finally {
      setBusy(false)
    }
  }

  const handleCancelActive = async () => {
    if (!progressInfo?.runId) return
    await window.mymateDesktop?.cancelAgentTask?.(progressInfo.runId)
    setStatusMessage('Cancellation requested.')
  }

  return (
    <div className="stack">
      <div className="page-header">
        <div className="page-header-text">
          <p className="eyebrow">Desktop Control</p>
          <h1>Computer Agent</h1>
          <p>
            Operate Windows apps, scoped trusted folders, VS Code, and allowlisted project commands with full audit logging.
          </p>
        </div>
        <div className="page-header-action">
          <button type="button" className="button primary" onClick={handleAddTrustedFolder}>
            + Authorize Folder
          </button>
        </div>
      </div>

      {errorMessage ? (
        <div className="content-card danger-text" role="alert">
          {errorMessage}
        </div>
      ) : null}
      {statusMessage ? (
        <div className="content-card muted" role="status">
          {statusMessage}
        </div>
      ) : null}
      {progressInfo && progressInfo.status === 'executing' ? (
        <div className="content-card" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <span>
            {progressInfo.detail || progressInfo.type} ({progressInfo.percent || 50}%)
          </span>
          <button type="button" className="button danger" onClick={handleCancelActive}>
            Cancel Task
          </button>
        </div>
      ) : null}

      <div className="content-card stack">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
          <div>
            <h2>Universal App &amp; Website Launcher</h2>
            <small>
              {discoveredApps.length
                ? `${discoveredApps.length} discovered Windows apps (${capabilities.platform})`
                : `Quick desktop applications (${capabilities.platform})`}
            </small>
          </div>
          <input
            type="search"
            value={appFilter}
            onChange={(event) => setAppFilter(event.target.value)}
            placeholder="Search or launch any installed app…"
            aria-label="Search installed Windows applications"
            style={{ maxWidth: 260 }}
          />
        </div>
        <div className="mymate-grid-3">
          {(appFilter.trim()
            ? discoveredApps
                .filter((app) => app.name.toLowerCase().includes(appFilter.trim().toLowerCase()))
                .slice(0, 12)
                .map((app) => ({ id: app.name, label: app.name, hint: app.source.replaceAll('_', ' ') }))
            : QUICK_APPS
          ).map((app) => (
            <button
              key={app.id}
              type="button"
              className="mymate-starter-card"
              onClick={() => handleLaunchApp(app.id, app.label)}
            >
              <strong>{app.label}</strong>
              <span>{app.hint}</span>
            </button>
          ))}
        </div>
      </div>

      <div className="mymate-grid-2">
        <div className="content-card stack">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
            <h2>Trusted Folders Explorer</h2>
            <div style={{ display: 'flex', gap: 6 }}>
              <button
                type="button"
                className="button secondary"
                disabled={!currentDir}
                onClick={() => handleOpenFolderAction(false)}
              >
                Open Explorer
              </button>
              <button
                type="button"
                className="button secondary"
                disabled={!currentDir}
                onClick={() => handleOpenFolderAction(true)}
              >
                Open VS Code
              </button>
            </div>
          </div>

          {trustedFolders.length === 0 ? (
            <div className="muted">
              No trusted folders added yet. Click <strong>+ Authorize Folder</strong> to scope which directories MAX may inspect or edit.
            </div>
          ) : (
            <>
              <div style={{ display: 'flex', gap: 8 }}>
                <select
                  value={selectedFolder}
                  onChange={(e) => {
                    setSelectedFolder(e.target.value)
                    setCurrentDir(e.target.value)
                  }}
                  aria-label="Select trusted folder"
                >
                  {trustedFolders.map((folder) => (
                    <option key={folder} value={folder}>
                      {folder}
                    </option>
                  ))}
                </select>
                {currentDir && selectedFolder && currentDir !== selectedFolder ? (
                  <button
                    type="button"
                    className="button secondary"
                    onClick={() => setCurrentDir(selectedFolder)}
                  >
                    Root
                  </button>
                ) : null}
              </div>

              <form onSubmit={handleSearchFiles} style={{ display: 'flex', gap: 8 }}>
                <input
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search filenames in folder…"
                />
                <button type="submit" className="button secondary" disabled={busy}>
                  Search
                </button>
              </form>

              <div style={{ border: '1px solid var(--border)', borderRadius: 10, padding: 10, maxHeight: 280, overflowY: 'auto' }}>
                {searchResults ? (
                  <div className="stack" style={{ gap: 6 }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                      <small>Search results ({searchResults.length})</small>
                      <button type="button" className="button ghost" onClick={() => setSearchResults(null)}>
                        Clear
                      </button>
                    </div>
                    {searchResults.map((item) => (
                      <div key={item.path} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                        <span style={{ fontSize: '0.82rem', wordBreak: 'break-all' }}>{item.path}</span>
                        {item.kind === 'file' ? (
                          <button type="button" className="button ghost" onClick={() => handleReadFile(item.path)}>
                            Read
                          </button>
                        ) : null}
                      </div>
                    ))}
                  </div>
                ) : entries.length === 0 ? (
                  <small>Empty directory.</small>
                ) : (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                    {entries.map((entry) => (
                      <div
                        key={entry.path}
                        style={{
                          display: 'flex',
                          justifyContent: 'space-between',
                          alignItems: 'center',
                          gap: 8,
                          padding: '4px 6px',
                          borderRadius: 6,
                        }}
                      >
                        <button
                          type="button"
                          className="button ghost"
                          style={{ justifyContent: 'flex-start', flex: 1, minHeight: 30, padding: '2px 6px' }}
                          onClick={() =>
                            entry.kind === 'directory' ? setCurrentDir(entry.path) : handleReadFile(entry.path)
                          }
                        >
                          <span>{entry.kind === 'directory' ? '[Folder]' : '[File]'}</span>
                          <span>{entry.name}</span>
                        </button>
                        <div style={{ display: 'flex', gap: 4 }}>
                          {entry.kind === 'file' ? (
                            <button
                              type="button"
                              className="button ghost"
                              style={{ minHeight: 28, padding: '2px 8px' }}
                              onClick={() => handleOpenFileAssociated(entry.path)}
                            >
                              Open
                            </button>
                          ) : null}
                          <button
                            type="button"
                            className="button danger"
                            style={{ minHeight: 28, padding: '2px 8px' }}
                            onClick={() => handleTrashFile(entry.path, entry.name)}
                          >
                            Trash
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="stack" style={{ gap: 8, borderTop: '1px solid var(--border)', paddingTop: 10 }}>
                <div className="eyebrow">Create Folder or File in Current Directory</div>
                <input
                  value={newItemName}
                  onChange={(e) => setNewItemName(e.target.value)}
                  placeholder="Name (e.g., notes.txt or docs)"
                />
                <textarea
                  rows={2}
                  value={newFileContent}
                  onChange={(e) => setNewFileContent(e.target.value)}
                  placeholder="Optional text content (for creating a file)"
                />
                <div style={{ display: 'flex', gap: 8 }}>
                  <button type="button" className="button secondary" disabled={busy || !newItemName.trim()} onClick={handleCreateFolder}>
                    Create Folder
                  </button>
                  <button type="button" className="button primary" disabled={busy || !newItemName.trim()} onClick={handleCreateFile}>
                    Create File
                  </button>
                </div>
              </div>
            </>
          )}
        </div>

        <div className="stack">
          <div className="content-card stack">
            <h2>Safe Project Command Runner</h2>
            <p className="muted" style={{ fontSize: '0.84rem', margin: 0 }}>
              Runs strictly allowlisted developer commands without shell injection inside the active trusted folder.
            </p>
            <div style={{ display: 'flex', gap: 8 }}>
              <select
                value={selectedCommand}
                onChange={(e) => setSelectedCommand(e.target.value)}
                aria-label="Allowlisted command"
              >
                {(capabilities.allowlistedCommands.length
                  ? capabilities.allowlistedCommands
                  : ['git status', 'git diff', 'git log', 'npm test', 'npm run build', 'node --version']
                ).map((cmd) => (
                  <option key={cmd} value={cmd}>
                    {cmd}
                  </option>
                ))}
              </select>
              <button
                type="button"
                className="button primary"
                disabled={busy || !currentDir}
                onClick={handleRunCommand}
              >
                {busy ? 'Running…' : 'Run'}
              </button>
            </div>
            {commandOutput ? (
              <div className="mymate-code-output">
                <div>{`Exit code: ${commandOutput.exitCode}`}</div>
                {commandOutput.stdout ? `\n${commandOutput.stdout}` : ''}
                {commandOutput.stderr ? `\n[stderr]\n${commandOutput.stderr}` : ''}
              </div>
            ) : null}
          </div>

          {previewFile ? (
            <div className="content-card stack">
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <strong>File Preview</strong>
                <button type="button" className="button ghost" onClick={() => setPreviewFile(null)}>
                  Close
                </button>
              </div>
              <small style={{ wordBreak: 'break-all' }}>{previewFile.path}</small>
              <div className="mymate-code-output">{previewFile.content}</div>
            </div>
          ) : null}
        </div>
      </div>

      <div className="content-card stack">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <h2>Action Audit History</h2>
          <button type="button" className="button ghost" onClick={loadAudits}>
            Refresh
          </button>
        </div>
        {audits.length === 0 ? (
          <small>No desktop actions logged yet.</small>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            {audits.map((item) => (
              <div
                key={item.id}
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  gap: 10,
                  padding: '8px 10px',
                  border: '1px solid var(--border)',
                  borderRadius: 10,
                  fontSize: '0.84rem',
                }}
              >
                <div style={{ minWidth: 0 }}>
                  <div style={{ display: 'flex', gap: 6, alignItems: 'center', flexWrap: 'wrap' }}>
                    <span className={`mymate-risk-badge ${(item.riskLevel || 'LOW').toLowerCase()}`}>
                      {item.riskLevel || 'LOW'}
                    </span>
                    <strong>{item.actionType}</strong>
                    <span className="mymate-tag">{item.status}</span>
                  </div>
                  <div className="muted" style={{ marginTop: 4 }}>{item.resultSummary || item.error || item.target || item.actionType}</div>
                </div>
                <small style={{ whiteSpace: 'nowrap' }}>
                  {item.createdAt ? new Date(item.createdAt).toLocaleString() : ''}
                </small>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  )
}
