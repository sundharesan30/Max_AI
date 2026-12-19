import { Folder, Menu, Plus, RefreshCw } from 'lucide-react'
import { statusLabel } from '../../utils/assistantStatus.js'

export default function Topbar({
  page,
  pageTitle,
  activeProjectName = '',
  providerStatus = null,
  syncStatus = 'local',
  refreshing = false,
  onNewChat,
  onRefresh,
  onNavigate,
  onMenu,
}) {
  const badge = statusLabel(providerStatus, syncStatus)
  const connectionTone = syncStatus === 'online'
    ? (badge.tone === 'warning' ? 'warning' : 'ready')
    : syncStatus === 'syncing'
      ? 'checking'
      : 'offline'
  const workspaceLabel = page === 'chat'
    ? (activeProjectName || 'General Workspace')
    : pageTitle

  return (
    <header className="topbar">
      <div className="topbar-left">
        <button
          className="icon-button mobile-menu"
          type="button"
          onClick={onMenu}
          aria-label="Open navigation"
        >
          <Menu size={17} />
        </button>

        <button
          type="button"
          className="topbar-workspace-badge"
          onClick={() => onNavigate?.(page === 'chat' && activeProjectName ? 'projects' : 'chat')}
          title={workspaceLabel}
        >
          <Folder size={13} />
          <span>{workspaceLabel}</span>
        </button>

        <button
          type="button"
          className="topbar-model-chip"
          onClick={() => onNavigate?.('settings')}
          title={providerStatus?.message || badge.text}
        >
          <span>{badge.text}</span>
        </button>

        <span className="topbar-status-pill" role="status" title={providerStatus?.message || badge.text}>
          <span className={`topbar-status-dot ${connectionTone}`} aria-hidden="true" />
          <span>{syncStatus === 'online' ? 'Connected' : syncStatus === 'syncing' ? 'Syncing' : 'Offline'}</span>
        </span>
      </div>

      <div className="topbar-right">
        <button
          className="topbar-action-btn"
          type="button"
          onClick={() => onNewChat?.()}
          aria-label="New conversation"
          title="New conversation"
        >
          <Plus size={14} />
          <span>New</span>
        </button>

        <button
          className={`topbar-action-btn icon-only ${refreshing ? 'spinning' : ''}`}
          type="button"
          disabled={refreshing}
          onClick={() => onRefresh?.()}
          aria-label="Refresh MAX"
          title="Refresh view, status & models (Ctrl+R)"
        >
          <RefreshCw size={14} />
        </button>
      </div>
    </header>
  )
}
