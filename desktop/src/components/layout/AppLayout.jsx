import { useState } from 'react'
import SeasonalAtmosphere from '../effects/SeasonalAtmosphere.jsx'
import Sidebar from './Sidebar.jsx'
import Topbar from './Topbar.jsx'

export default function AppLayout({
  page,
  pageTitle,
  activeConversationId,
  activeProjectId,
  activeProjectName,
  conversations,
  projects,
  connectors,
  providerStatus,
  refreshing,
  onNavigate,
  onNewChat,
  onSelectConversation,
  onDeleteConversation,
  onBulkDeleteConversations,
  onClearAllConversations,
  onExportConversations,
  onRefresh,
  settings,
  syncState,
  onRetrySync,
  children,
}) {
  const isChatMode = page === 'chat'
  const [collapsed, setCollapsed] = useState(false)
  const [mobileOpen, setMobileOpen] = useState(false)

  const navigate = (target, payload) => {
    onNavigate(target, payload)
    setMobileOpen(false)
  }

  return (
    <div className={`app-shell ${isChatMode ? 'assistant-mode' : ''} ${collapsed ? 'sidebar-small' : ''} ${mobileOpen ? 'mobile-nav-open' : ''}`}>
      <SeasonalAtmosphere
        enabled={settings?.seasonalEffectsEnabled !== false}
        region={settings?.seasonRegion || 'india'}
      />
      {mobileOpen && (
        <button className="mobile-scrim" type="button" onClick={() => setMobileOpen(false)} aria-label="Close navigation" />
      )}

      <Sidebar
        activePage={page}
        activeConversationId={activeConversationId}
        activeProjectId={activeProjectId}
        conversations={conversations}
        projects={projects}
        connectors={connectors}
        onNavigate={navigate}
        onNewChat={() => {
          onNewChat?.()
          setMobileOpen(false)
        }}
        onSelectConversation={(id, projectId) => {
          onSelectConversation?.(id, projectId)
          setMobileOpen(false)
        }}
        onDeleteConversation={onDeleteConversation}
        onBulkDeleteConversations={onBulkDeleteConversations}
        onClearAllConversations={onClearAllConversations}
        onExportConversations={onExportConversations}
        collapsed={collapsed}
        onToggle={() => setCollapsed((value) => !value)}
        userName={settings.userName}
      />

      <div className="app-main">
        <Topbar
          page={page}
          pageTitle={pageTitle}
          activeProjectName={activeProjectName}
          providerStatus={providerStatus}
          syncStatus={syncState?.status}
          refreshing={refreshing}
          onNewChat={() => onNewChat?.()}
          onRefresh={onRefresh}
          onNavigate={navigate}
          onMenu={() => setMobileOpen(true)}
        />

        {['offline', 'error', 'syncing'].includes(syncState?.status) && (
          <div className={`sync-banner ${syncState.status}`} role="status">
            <span>{syncState.status === 'syncing' ? '↻' : '!'}</span>
            <p>{syncState.status === 'syncing' ? 'Synchronizing workspace…' : syncState.message || 'Server unavailable. Cached data is read-only.'}</p>
            {syncState.status !== 'syncing' && <button type="button" onClick={onRetrySync}>Retry</button>}
          </div>
        )}

        <main
          key={page}
          className={`page-content ${isChatMode ? 'assistant-page-content' : ''}`}
          data-page={page}
        >
          {children}
        </main>
      </div>
    </div>
  )
}
