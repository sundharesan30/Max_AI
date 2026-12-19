import { useMemo, useState } from 'react'
import {
  Activity,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Download,
  FolderKanban,
  MessageSquare,
  Plug,
  Plus,
  Settings,
  Trash2,
  Zap,
} from 'lucide-react'
import { groupConversationsByDate, searchConversations } from '../../utils/conversationHistory.js'
import MaxLogo from '../common/MaxLogo.jsx'

const PRIMARY_NAV = [
  { id: 'chat', label: 'Chat', Icon: MessageSquare },
  { id: 'projects', label: 'Projects', Icon: FolderKanban },
  { id: 'activity', label: 'Activity', Icon: Activity },
  { id: 'connectors', label: 'Connected apps', Icon: Plug },
  { id: 'automations', label: 'Automations', Icon: Zap },
]

export default function Sidebar({
  activePage,
  activeConversationId = null,
  activeProjectId = '',
  conversations = [],
  projects = [],
  connectors = [],
  onNavigate,
  onNewChat,
  onSelectConversation,
  onDeleteConversation,
  onBulkDeleteConversations,
  onClearAllConversations,
  onExportConversations,
  collapsed,
  onToggle,
  userName,
}) {
  const [historyQuery, setHistoryQuery] = useState('')
  const [expandedProjectIds, setExpandedProjectIds] = useState({})
  const [selectMode, setSelectMode] = useState(false)
  const [selectedIds, setSelectedIds] = useState([])

  const activeProjects = useMemo(
    () => (Array.isArray(projects) ? projects : []).filter((p) => p.status !== 'ARCHIVED'),
    [projects],
  )

  const connectedCount = useMemo(
    () => (Array.isArray(connectors) ? connectors : []).filter((c) => c.connected).length,
    [connectors],
  )

  const recentConversations = useMemo(() => {
    const filtered = searchConversations(conversations, historyQuery)
    return groupConversationsByDate(filtered.slice(0, 60))
  }, [conversations, historyQuery])

  const projectConversationsMap = useMemo(() => {
    const map = new Map()
    for (const conv of conversations) {
      if (!conv.projectId) continue
      const list = map.get(conv.projectId) || []
      list.push(conv)
      map.set(conv.projectId, list)
    }
    return map
  }, [conversations])

  const toggleProjectExpand = (projectId) => {
    setExpandedProjectIds((prev) => ({ ...prev, [projectId]: !prev[projectId] }))
  }

  const toggleSelection = (id) => {
    setSelectedIds((prev) => (prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]))
  }

  const handleBulkDelete = async () => {
    if (!selectedIds.length) return
    const ok = await onBulkDeleteConversations?.(selectedIds)
    if (ok) {
      setSelectedIds([])
      setSelectMode(false)
    }
  }

  return (
    <aside className={`sidebar ${collapsed ? 'collapsed' : ''}`}>
      <div className="brand-row">
        <button
          className="brand"
          type="button"
          onClick={() => onNewChat?.()}
          aria-label="MAX Home"
        >
          {collapsed ? (
            <MaxLogo variant="icon" size="collapsed" alt="MAX" />
          ) : (
            <>
              <MaxLogo variant="full" size="sidebar" alt="MAX" />
              <small className="brand-sub">Personal AI</small>
            </>
          )}
        </button>
        <button
          className="icon-button sidebar-toggle"
          type="button"
          onClick={onToggle}
          aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          title={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
        >
          {collapsed ? <ChevronRight size={15} /> : <ChevronLeft size={15} />}
        </button>
      </div>

      <button
        className="sidebar-new-chat"
        type="button"
        onClick={() => onNewChat?.()}
        aria-label="New conversation"
        title="New conversation"
      >
        <Plus size={15} />
        {!collapsed && <span>New conversation</span>}
      </button>

      <div className="sidebar-scroll">
        <nav aria-label="Main navigation">
          <div className="sidebar-nav-group">
            {PRIMARY_NAV.map(({ id, label, Icon }) => (
              <button
                key={id}
                type="button"
                className={`sidebar-nav-btn ${activePage === id ? 'active' : ''}`}
                onClick={() => onNavigate(id)}
                title={label}
              >
                <Icon size={15} />
                {!collapsed && <span>{label}</span>}
                {!collapsed && id === 'connectors' && connectedCount > 0 && (
                  <span className="sidebar-badge">{connectedCount}</span>
                )}
              </button>
            ))}
          </div>
        </nav>

        {!collapsed && activeProjects.length > 0 && (
          <div className="sidebar-projects" aria-label="Projects">
            <div className="sidebar-section-label">
              <span>Projects</span>
              <button
                type="button"
                className="sidebar-section-action"
                onClick={() => onNavigate('projects')}
                title="Open Projects workspace"
              >
                All
              </button>
            </div>
            {activeProjects.slice(0, 8).map((project) => {
              const projectChats = projectConversationsMap.get(project.id) || []
              const isExpanded = Boolean(expandedProjectIds[project.id] || activeProjectId === project.id)
              return (
                <div key={project.id}>
                  <div className="sidebar-project-row">
                    <button
                      type="button"
                      className={`sidebar-project-toggle ${activeProjectId === project.id && activePage === 'chat' ? 'active' : ''}`}
                      onClick={() => toggleProjectExpand(project.id)}
                      title={project.name}
                    >
                      {isExpanded ? <ChevronDown size={13} /> : <ChevronRight size={13} />}
                      <FolderKanban size={13} />
                      <span>{project.name}</span>
                    </button>
                    <button
                      type="button"
                      className="sidebar-section-action"
                      aria-label={`New chat in ${project.name}`}
                      title={`New chat in ${project.name}`}
                      onClick={() => onNavigate('chat', { projectId: project.id })}
                    >
                      <Plus size={12} />
                    </button>
                  </div>
                  {isExpanded && projectChats.length > 0 && (
                    <div className="sidebar-project-chats">
                      {projectChats.slice(0, 6).map((item) => (
                        <div
                          key={item.id}
                          className={`sidebar-history-item ${activeConversationId === item.id && activePage === 'chat' ? 'active' : ''}`}
                        >
                          <button
                            type="button"
                            className="sidebar-history-title"
                            onClick={() => onSelectConversation?.(item.id, project.id)}
                            title={item.title || 'Conversation'}
                          >
                            {item.title || 'New conversation'}
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )
            })}
          </div>
        )}

        {!collapsed && (
          <div className="sidebar-history" aria-label="Conversation history">
            <div className="sidebar-section-label">
              <span>Chat history</span>
              {conversations.length > 0 && (
                <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                  <button
                    type="button"
                    className="sidebar-section-action"
                    onClick={() => {
                      setSelectMode((v) => !v)
                      setSelectedIds([])
                    }}
                    title={selectMode ? 'Cancel selection' : 'Select conversations'}
                  >
                    {selectMode ? 'Done' : 'Select'}
                  </button>
                  <button
                    type="button"
                    className="sidebar-section-action"
                    onClick={() => onExportConversations?.()}
                    title="Export conversation history"
                    aria-label="Export conversation history"
                  >
                    <Download size={12} />
                  </button>
                  <button
                    type="button"
                    className="sidebar-section-action"
                    onClick={() => onClearAllConversations?.()}
                    title="Clear all conversation history"
                  >
                    Clear
                  </button>
                </div>
              )}
            </div>

            {selectMode && selectedIds.length > 0 && (
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '4px 6px', marginBottom: 4, borderRadius: 6, background: 'var(--surface-alt)', fontSize: '0.74rem' }}>
                <span>{selectedIds.length} selected</span>
                <button
                  type="button"
                  className="button danger-outline compact"
                  style={{ minHeight: 24, padding: '2px 8px', fontSize: '0.72rem' }}
                  onClick={handleBulkDelete}
                >
                  Delete selected
                </button>
              </div>
            )}

            <input
              type="search"
              className="sidebar-history-search"
              value={historyQuery}
              onChange={(e) => setHistoryQuery(e.target.value)}
              placeholder="Search conversations…"
              aria-label="Search conversation history"
            />
            {recentConversations.length === 0 ? (
              <p className="muted" style={{ fontSize: '0.74rem', padding: '4px 8px', margin: 0 }}>
                {historyQuery ? 'No matching conversations' : 'No saved conversations yet'}
              </p>
            ) : (
              recentConversations.map((group) => (
                <div key={group.label}>
                  <div className="sidebar-history-group-label">{group.label}</div>
                  {(group.conversations || []).map((item) => (
                    <div
                      key={item.id}
                      className={`sidebar-history-item ${activeConversationId === item.id && activePage === 'chat' ? 'active' : ''}`}
                    >
                      {selectMode && (
                        <input
                          type="checkbox"
                          checked={selectedIds.includes(item.id)}
                          onChange={() => toggleSelection(item.id)}
                          aria-label={`Select ${item.title || 'conversation'}`}
                          style={{ width: 'auto', margin: '0 4px 0 2px', flexShrink: 0 }}
                        />
                      )}
                      <button
                        type="button"
                        className="sidebar-history-title"
                        onClick={() => (
                          selectMode
                            ? toggleSelection(item.id)
                            : onSelectConversation?.(item.id, item.projectId || null)
                        )}
                        title={item.title || 'Conversation'}
                      >
                        {item.title || 'New conversation'}
                      </button>
                      {!selectMode && (
                        <button
                          type="button"
                          className="sidebar-history-delete"
                          onClick={(e) => {
                            e.stopPropagation()
                            void onDeleteConversation?.(item.id)
                          }}
                          aria-label={`Delete ${item.title || 'conversation'}`}
                          title="Delete conversation"
                        >
                          <Trash2 size={12} />
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              ))
            )}
          </div>
        )}
      </div>

      <div className="sidebar-footer">
        <button
          type="button"
          className={`sidebar-profile ${activePage === 'settings' ? 'active' : ''}`}
          onClick={() => onNavigate('settings')}
          title="Settings"
          aria-label="Open Settings"
        >
          <span className="avatar">{userName?.charAt(0).toUpperCase() || 'M'}</span>
          {!collapsed && (
            <span style={{ minWidth: 0, flex: 1 }}>
              <strong>{userName || 'Settings'}</strong>
              <small>Settings &amp; Context</small>
            </span>
          )}
          {!collapsed && <Settings size={14} style={{ flexShrink: 0 }} />}
        </button>
      </div>
    </aside>
  )
}
