import { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import ConfirmDialog from './components/common/ConfirmDialog.jsx'
import ErrorBoundary from './components/common/ErrorBoundary.jsx'
import SplashScreen from './components/common/SplashScreen.jsx'
import Toast from './components/common/Toast.jsx'
import AppLayout from './components/layout/AppLayout.jsx'
import { useAppData } from './context/AppDataContext.jsx'
import { useAuth } from './context/AuthContext.jsx'
import AssistantPage from './pages/AssistantPageCloud.jsx'
import OnboardingPage from './pages/OnboardingPage.jsx'
const ActivityPage = lazy(() => import('./pages/ActivityPage.jsx'))
const AutomationsPage = lazy(() => import('./pages/AutomationsPage.jsx'))
const ConnectedAppsPage = lazy(() => import('./pages/ConnectedAppsPage.jsx'))
const FilesPage = lazy(() => import('./pages/FilesPage.jsx'))
const ImageStudioPage = lazy(() => import('./pages/ImageStudioPage.jsx'))
const ProjectsPage = lazy(() => import('./pages/ProjectsPage.jsx'))
const SettingsPage = lazy(() => import('./pages/SettingsPage.jsx'))
import { assistantApi } from './services/assistantApi.js'
import { connectorApi } from './services/connectorApi.js'
import { downloadExportArtifact } from './utils/conversationHistory.js'
import { createPetVoiceRequest } from './utils/petVoiceRequest.js'
import { proactiveAssistantApi } from './services/proactiveAssistantApi.js'
import { testDesktopNotification } from './services/desktopService.js'

const TITLES = {
  chat: 'Chat',
  projects: 'Projects',
  files: 'Files & Documents',
  activity: 'Activity',
  connectors: 'Connected apps',
  automations: 'Automations',
  images: 'Image Studio',
  settings: 'Settings',
}

const PAGE_ALIASES = {
  assistant: 'chat',
  dashboard: 'chat',
  tasks: 'activity',
  reminders: 'activity',
  calendar: 'activity',
  notes: 'activity',
  habits: 'activity',
  agent: 'automations',
  memory: 'settings',
  spoken: 'chat',
  prompts: 'chat',
}

export default function App() {
  const { user, status } = useAuth()
  const { settings, projects, syncState, actions } = useAppData()
  const [page, setPage] = useState('chat')
  const [activeConversationId, setActiveConversationId] = useState(null)
  const [activeProjectId, setActiveProjectId] = useState('')
  const [conversations, setConversations] = useState([])
  const [providerStatus, setProviderStatus] = useState(null)
  const [connectors, setConnectors] = useState([])
  const [newChatToken, setNewChatToken] = useState(0)
  const [refreshToken, setRefreshToken] = useState(0)
  const [refreshing, setRefreshing] = useState(false)
  const [assistantRequest, setAssistantRequest] = useState(null)
  const [activityTab, setActivityTab] = useState('tasks')
  const [confirmState, setConfirmState] = useState(null)
  const [toast, setToast] = useState({ message: '', tone: 'success' })
  const refreshInFlightRef = useRef(false)

  const askConfirmation = useCallback((config) => new Promise((resolve) => {
    setConfirmState({ ...config, resolve })
  }), [])

  const resolveConfirmation = useCallback((accepted) => {
    setConfirmState((current) => {
      current?.resolve?.(Boolean(accepted))
      return null
    })
  }, [])

  const refreshAssistantMeta = useCallback(async ({ refreshModels = false } = {}) => {
    if (!user || syncState.status === 'offline') return
    try {
      const [convList, provStatus, connList] = await Promise.all([
        assistantApi.conversations().catch(() => null),
        (refreshModels
          ? assistantApi.refreshModels().catch(() => assistantApi.status().catch(() => null))
          : assistantApi.status().catch(() => null)),
        connectorApi.status().catch(() => null),
      ])
      if (Array.isArray(convList)) setConversations(convList)
      if (provStatus) setProviderStatus(provStatus)
      if (Array.isArray(connList)) setConnectors(connList)
    } catch {
      // Transient metadata refresh errors keep existing state
    }
  }, [syncState.status, user])

  useEffect(() => {
    if (user && syncState.status === 'online') {
      void refreshAssistantMeta()
    }
  }, [refreshAssistantMeta, syncState.status, user])

  useEffect(() => {
    if (!user || syncState.status !== 'online' || !settings.briefingEnabled || settings.backgroundActivityEnabled === false) return undefined
    let disposed = false
    const deliverBriefingWhenDue = async () => {
      const now = new Date()
      const parts = new Intl.DateTimeFormat('en-GB', { timeZone: user.timeZone || 'UTC', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(now)
      const localTime = `${parts.find((part) => part.type === 'hour')?.value || '00'}:${parts.find((part) => part.type === 'minute')?.value || '00'}`
      if (localTime !== settings.briefingTime) return
      try {
        const briefing = await proactiveAssistantApi.briefing({ weather: settings.briefingWeather, news: settings.briefingNews })
        if (disposed) return
        const job = await proactiveAssistantApi.createJob({
          type: 'DAILY_BRIEFING', title: 'Daily briefing', detail: `Prepared for ${briefing.date}.`,
          dedupeKey: `daily-briefing:${briefing.date}`,
        })
        if (disposed || job.status === 'completed') return
        const items = (briefing.calendar?.length || 0) + (briefing.pendingTasks?.length || 0) + (briefing.reminders?.length || 0)
        const notification = await testDesktopNotification({
          title: 'MAX daily briefing',
          body: items ? `Your briefing is ready: ${briefing.calendar?.length || 0} calendar item(s), ${briefing.pendingTasks?.length || 0} open task(s), and ${briefing.reminders?.length || 0} reminder(s).` : 'Your briefing is ready. Your schedule is clear right now.',
        })
        if (notification.shown) await proactiveAssistantApi.updateJob(job.id, { status: 'COMPLETED', detail: 'Delivered as a desktop notification.' })
      } catch {
        // Background delivery is best-effort; no fabricated completion status is recorded.
      }
    }
    void deliverBriefingWhenDue()
    const timer = window.setInterval(() => { void deliverBriefingWhenDue() }, 60_000)
    return () => { disposed = true; window.clearInterval(timer) }
  }, [settings.backgroundActivityEnabled, settings.briefingEnabled, settings.briefingNews, settings.briefingTime, settings.briefingWeather, syncState.status, user])

  const handleSafeRefresh = useCallback(async () => {
    if (refreshInFlightRef.current) return
    refreshInFlightRef.current = true
    setRefreshing(true)
    try {
      await Promise.all([
        actions.syncFromServer({ quiet: true }),
        refreshAssistantMeta({ refreshModels: true }),
      ])
      setRefreshToken((current) => current + 1)
    } finally {
      refreshInFlightRef.current = false
      setRefreshing(false)
    }
  }, [actions, refreshAssistantMeta])

  useEffect(() => {
    const unsubscribe = window.mymateDesktop?.onSafeRefreshRequested?.(() => {
      void handleSafeRefresh()
    })
    const onKeyDown = (event) => {
      const isCtrlR = (event.ctrlKey || event.metaKey)
        && !event.shiftKey
        && !event.altKey
        && String(event.key || '').toLowerCase() === 'r'
      const isF5 = event.key === 'F5' && !event.ctrlKey && !event.metaKey && !event.shiftKey && !event.altKey
      if (isCtrlR || isF5) {
        event.preventDefault()
        void handleSafeRefresh()
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => {
      unsubscribe?.()
      window.removeEventListener('keydown', onKeyDown)
    }
  }, [handleSafeRefresh])

  const navigate = useCallback((target, request = '') => {
    const rawTarget = String(target || 'chat').trim().toLowerCase()
    const normalizedTarget = PAGE_ALIASES[rawTarget] || rawTarget
    if (normalizedTarget === 'activity' && ['tasks', 'reminders', 'calendar'].includes(rawTarget)) {
      setActivityTab(rawTarget)
    }
    setPage(TITLES[normalizedTarget] ? normalizedTarget : 'chat')
    if (rawTarget === 'spoken' && !request) {
      setAssistantRequest({
        id: `voice-start-${Date.now()}-${Math.random()}`,
        prompt: '',
        attachments: [],
        startVoice: true,
        walkAndTalk: true,
        speakReply: true,
      })
      return
    }
    if (normalizedTarget === 'chat' && request) {
      const normalized = typeof request === 'string'
        ? { prompt: request, attachments: [], speakReply: false }
        : request
      if (normalized.projectId !== undefined) {
        setActiveProjectId(normalized.projectId || '')
      }
      setAssistantRequest({
        id: `assistant-request-${Date.now()}-${Math.random()}`,
        prompt: String(normalized.prompt || ''),
        attachments: Array.isArray(normalized.attachments) ? normalized.attachments : [],
        projectId: normalized.projectId || null,
        documentIds: Array.isArray(normalized.documentIds) ? normalized.documentIds : [],
        conversationId: normalized.conversationId || null,
        speakReply: Boolean(normalized.speakReply),
        walkAndTalk: Boolean(normalized.walkAndTalk),
        startVoice: Boolean(normalized.startVoice),
      })
    }
  }, [])

  const handleNewChat = useCallback(() => {
    setPage('chat')
    setActiveConversationId(null)
    setNewChatToken((current) => current + 1)
  }, [])

  const handleSelectConversation = useCallback((conversationId, projectId = null) => {
    setPage('chat')
    setActiveConversationId(conversationId || null)
    if (projectId !== undefined && projectId !== null) {
      setActiveProjectId(projectId)
    }
    if (conversationId) {
      setAssistantRequest({
        id: `open-conv-${Date.now()}-${Math.random()}`,
        conversationId,
        projectId: projectId || null,
        prompt: '',
        attachments: [],
      })
    }
  }, [])

  const handleDeleteConversation = useCallback(async (id) => {
    if (!id) return false
    const match = conversations.find((item) => item.id === id)
    const ok = await askConfirmation({
      title: 'Delete conversation?',
      message: `Permanently delete "${match?.title || 'this conversation'}"? Your files and project data will not be removed.`,
      confirmLabel: 'Delete chat',
    })
    if (!ok) return false
    try {
      await assistantApi.removeConversation(id)
      setConversations((prev) => prev.filter((item) => item.id !== id))
      if (activeConversationId === id) {
        handleNewChat()
      }
      setToast({ message: 'Conversation deleted.', tone: 'success' })
      return true
    } catch (error) {
      setToast({ message: error?.message || 'Could not delete conversation.', tone: 'error' })
      return false
    }
  }, [activeConversationId, askConfirmation, conversations, handleNewChat])

  const handleBulkDeleteConversations = useCallback(async (ids) => {
    const cleanIds = Array.isArray(ids) ? ids.filter(Boolean) : []
    if (!cleanIds.length) return false
    const ok = await askConfirmation({
      title: `Delete ${cleanIds.length} conversation${cleanIds.length === 1 ? '' : 's'}?`,
      message: 'Selected conversations will be permanently deleted. Your files, memories, and project data will remain intact.',
      confirmLabel: `Delete (${cleanIds.length})`,
    })
    if (!ok) return false
    try {
      await assistantApi.bulkRemoveConversations(cleanIds)
      setConversations((prev) => prev.filter((item) => !cleanIds.includes(item.id)))
      if (activeConversationId && cleanIds.includes(activeConversationId)) {
        handleNewChat()
      }
      setToast({ message: `Deleted ${cleanIds.length} conversation${cleanIds.length === 1 ? '' : 's'}.`, tone: 'success' })
      return true
    } catch (error) {
      setToast({ message: error?.message || 'Could not delete selected conversations.', tone: 'error' })
      return false
    }
  }, [activeConversationId, askConfirmation, handleNewChat])

  const handleClearAllConversations = useCallback(async () => {
    if (!conversations.length) return false
    const ok = await askConfirmation({
      title: 'Clear all chat history?',
      message: `This will permanently delete all ${conversations.length} conversation${conversations.length === 1 ? '' : 's'}. Your uploaded files and projects will NOT be deleted.`,
      confirmLabel: 'Clear all chats',
    })
    if (!ok) return false
    try {
      await assistantApi.clearConversations()
      setConversations([])
      handleNewChat()
      setToast({ message: 'All chat history cleared. Your files and projects remain intact.', tone: 'success' })
      return true
    } catch (error) {
      setToast({ message: error?.message || 'Could not clear chat history.', tone: 'error' })
      return false
    }
  }, [askConfirmation, conversations.length, handleNewChat])

  const handleExportAllConversations = useCallback(async () => {
    if (!conversations.length) {
      setToast({ message: 'There is no chat history to export yet.', tone: 'error' })
      return
    }
    try {
      const payload = await assistantApi.exportAllConversations('markdown')
      downloadExportArtifact(payload)
      setToast({ message: 'Exported chat history.', tone: 'success' })
    } catch (error) {
      setToast({ message: error?.message || 'Could not export chat history.', tone: 'error' })
    }
  }, [conversations.length])

  useEffect(() => {
    let disposed = false
    const consumePetVoiceRequest = async () => {
      try {
        const requested = await window.mymateDesktop?.consumePetVoiceRequest?.()
        if (!disposed && requested) {
          setPage('chat')
          setAssistantRequest(createPetVoiceRequest())
        }
      } catch {
        // Pet voice shortcut is optional in web preview.
      }
    }
    const unsubscribe = window.mymateDesktop?.onPetVoiceRequested?.(() => {
      void consumePetVoiceRequest()
    })
    const unsubscribeTrayVoice = window.mymateDesktop?.onTrayVoiceRequested?.(() => {
      setPage('chat')
      setAssistantRequest(createPetVoiceRequest())
    })
    const unsubscribeTrayFocus = window.mymateDesktop?.onTrayFocusComposer?.(() => {
      setPage('chat')
    })
    const unsubscribeTrayNewChat = window.mymateDesktop?.onTrayNewChatRequested?.(() => {
      setPage('chat')
      setActiveConversationId(null)
      setNewChatToken((current) => current + 1)
    })
    void consumePetVoiceRequest()
    return () => {
      disposed = true
      unsubscribe?.()
      unsubscribeTrayVoice?.()
      unsubscribeTrayFocus?.()
      unsubscribeTrayNewChat?.()
    }
  }, [])

  const activeProjectName = useMemo(() => {
    if (!activeProjectId) return ''
    return (projects || []).find((p) => p.id === activeProjectId)?.name || ''
  }, [activeProjectId, projects])

  if (status === 'loading') {
    return <SplashScreen statusText="Opening MAX…" />
  }

  if (!user) return <OnboardingPage />

  const pages = {
    chat: (
      <AssistantPage
        initialRequest={assistantRequest}
        activeConversationId={activeConversationId}
        activeProjectId={activeProjectId}
        providerStatus={providerStatus}
        newChatToken={newChatToken}
        refreshToken={refreshToken}
        onPromptConsumed={() => setAssistantRequest(null)}
        onConversationChange={setActiveConversationId}
        onProjectChange={setActiveProjectId}
        onProviderStatusChange={setProviderStatus}
        onHistoryMutated={() => void refreshAssistantMeta()}
        onClearCurrentConversation={handleDeleteConversation}
      />
    ),
    projects: <ProjectsPage onNavigate={navigate} onSelectConversation={handleSelectConversation} />,
    files: <FilesPage onNavigate={navigate} />,
    activity: <ActivityPage initialTab={activityTab} />,
    connectors: <ConnectedAppsPage onConnectorsChanged={refreshAssistantMeta} />,
    automations: <AutomationsPage onNavigate={navigate} />,
    images: <ImageStudioPage />,
    settings: (
      <SettingsPage
        onNavigate={navigate}
        providerStatus={providerStatus}
        onProviderStatusChange={setProviderStatus}
        onConnectorsChanged={refreshAssistantMeta}
      />
    ),
  }

  return (
    <ErrorBoundary>
      <AppLayout
        page={page}
        pageTitle={TITLES[page] || 'Chat'}
        activeConversationId={activeConversationId}
        activeProjectId={activeProjectId}
        activeProjectName={activeProjectName}
        conversations={conversations}
        projects={projects}
        connectors={connectors}
        providerStatus={providerStatus}
        refreshing={refreshing}
        onNavigate={navigate}
        onNewChat={handleNewChat}
        onSelectConversation={handleSelectConversation}
        onDeleteConversation={handleDeleteConversation}
        onBulkDeleteConversations={handleBulkDeleteConversations}
        onClearAllConversations={handleClearAllConversations}
        onExportConversations={handleExportAllConversations}
        onRefresh={handleSafeRefresh}
        settings={{ ...settings, userName: user.name }}
        syncState={syncState}
        onRetrySync={() => actions.syncFromServer()}
      >
        <ErrorBoundary key={page}>
          <Suspense fallback={<div className="loading-inline">Loading workspace…</div>}>
            {pages[page] || pages.chat}
          </Suspense>
        </ErrorBoundary>
      </AppLayout>
      <ConfirmDialog
        open={Boolean(confirmState)}
        title={confirmState?.title || 'Confirm deletion'}
        message={confirmState?.message || ''}
        confirmLabel={confirmState?.confirmLabel || 'Delete'}
        tone="danger"
        onConfirm={() => resolveConfirmation(true)}
        onCancel={() => resolveConfirmation(false)}
      />
      <Toast
        message={toast.message}
        tone={toast.tone}
        onDismiss={() => setToast({ message: '', tone: 'success' })}
      />
    </ErrorBoundary>
  )
}
