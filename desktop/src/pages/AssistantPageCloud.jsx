import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { ArrowUp, Download, FileDown, FolderOpen, Mic, Paperclip, Radio, RefreshCw, Share2, Square, Trash2, Volume2, VolumeX } from 'lucide-react'
import ConfirmDialog from '../components/common/ConfirmDialog.jsx'
import DailyPlanDialog from '../components/assistant/DailyPlanDialog.jsx'
import ShareDialog from '../components/share/ShareDialog.jsx'
import VoiceRecordingOverlay from '../components/assistant/VoiceRecordingOverlay.jsx'
import MaxLogo from '../components/common/MaxLogo.jsx'
import { ProgressBar } from '../components/ui/progress-bar'

import { useAppData } from '../context/AppDataContext.jsx'
import { useVoiceAssistant } from '../hooks/useVoiceAssistant.js'
import { agentApi } from '../services/agentApi.js'
import { artifactApi } from '../services/artifactApi.js'
import { assistantApi } from '../services/assistantApi.js'
import {
  cancelDesktopAgentRun,
  executeApprovedDesktopAction,
  formatDesktopOutcomeReply,
  openDesktopMicrophoneSettings,
  pickTrustedFolder,
  registerDesktopBackgroundTask,
  saveGeneratedArtifact,
  subscribeDesktopAgentProgress,
  updateDesktopBackgroundTask,
} from '../services/desktopService.js'
import { preferenceApi } from '../services/preferenceApi.js'
import { createWakeWordController, isLocalWakeWordSupported } from '../utils/wakeWord.js'
import {
  ASSISTANT_FILE_ACCEPT,
  assistantClipboardFiles,
  formatAttachmentSize,
  prepareAssistantAttachment,
  validateAssistantFile,
  validateAttachmentSelection,
} from '../utils/assistantAttachments.js'
import {
  MAX_TOOL_STEPS,
  buildClientToolObservation,
  clientActionFingerprint,
  isTrustedFolderMissingError,
  shouldAutoRunAssistantAction,
  shouldAutoRunProposal,
  shouldFeedToolObservationBack,
} from '../utils/assistantActionSafety.js'
import { parseAssistantCommand } from '../utils/assistantParser.js'
import { downloadExportArtifact, formatConversationMarkdown } from '../utils/conversationHistory.js'
import {
  assistantModelGroups,
  assistantModelOptions,
  modelName,
  providerName,
  resolveAssistantModelSelection,
  statusTitle,
} from '../utils/assistantStatus.js'
import { buildDailyPlan } from '../utils/dailyPlanner.js'
import { localDateKey } from '../utils/dateHelpers.js'

const MAX_ASSISTANT_MESSAGE_LENGTH = 8000

import ErrorBoundary from '../components/common/ErrorBoundary.jsx'
import AssistantMessageContent from '../components/assistant/AssistantMessageContent.jsx'
import MessageMediaGallery from '../components/assistant/MessageMediaGallery.jsx'
import { resolveAssistantMediaUrl } from '../utils/assistantImages.js'

const GEO_CACHE_TTL_MS = 5 * 60_000
const LOCATION_QUERY_RE = /\b(?:flight|flights|train|trains|bus|buses|hotel|hotels|movie|movies|theatre|near\s+me|weather|forecast|temperature|restaurant|cafe|cab|book\s+|ticket|irctc|distance|route|maps?)\b/i
let cachedGeoLocation = null
let cachedGeoExpiresAt = 0

function resolvePermittedLocation(settings, queryText = '') {
  if (settings?.manualLocation) {
    return Promise.resolve({ city: settings.manualLocation, source: 'manual' })
  }
  if (!settings?.locationPermission || !globalThis.navigator?.geolocation?.getCurrentPosition) {
    return Promise.resolve(null)
  }
  if (cachedGeoLocation && cachedGeoExpiresAt > Date.now()) {
    return Promise.resolve(cachedGeoLocation)
  }
  // Never block ordinary non-location chat messages waiting for OS geolocation
  if (!LOCATION_QUERY_RE.test(String(queryText || ''))) {
    return Promise.resolve(null)
  }
  return new Promise((resolve) => {
    const timer = setTimeout(() => resolve({ source: 'geolocation' }), 1800)
    try {
      globalThis.navigator.geolocation.getCurrentPosition(
        (pos) => {
          clearTimeout(timer)
          cachedGeoLocation = {
            lat: Number(pos.coords.latitude.toFixed(5)),
            lon: Number(pos.coords.longitude.toFixed(5)),
            source: 'geolocation',
          }
          cachedGeoExpiresAt = Date.now() + GEO_CACHE_TTL_MS
          resolve(cachedGeoLocation)
        },
        () => {
          clearTimeout(timer)
          resolve({ source: 'geolocation' })
        },
        { enableHighAccuracy: false, timeout: 1600, maximumAge: 300_000 },
      )
    } catch {
      clearTimeout(timer)
      resolve({ source: 'geolocation' })
    }
  })
}

const AssistantMessageRow = memo(function AssistantMessageRow({
  message,
  trustedFolders,
  isSpeakingThis,
  onToggleSpeak,
  onShareArtifact,
  onShareMessage,
  onSaveArtifactSuccess,
  onSaveArtifactError,
  onSavePdf,
  onSaveImage,
}) {
  const visualAttachments = (message.attachments || []).filter((item) =>
    ['image', 'web_image', 'generated_image'].includes(item?.kind),
  )
  const fileAttachments = (message.attachments || []).filter((item) =>
    item && !['image', 'web_image', 'generated_image'].includes(item.kind),
  )
  return (
    <article className={`mymate-msg-row ${message.role}`}>
      {message.role === 'assistant' && (
        <span className="mymate-msg-avatar" aria-hidden="true">
          <MaxLogo variant="icon" size="avatar" decorative />
        </span>
      )}
      <div className="mymate-msg-bubble">
        {fileAttachments.length > 0 && (
          <div className="message-attachments" aria-label="Attached files">
            {fileAttachments.map((attachment, idx) => (
              <span className={`message-attachment ${attachment.kind}`} key={`${message.id}-${attachment.name}-${idx}`}>
                <i aria-hidden="true">{attachment.kind === 'video' ? '▶' : attachment.kind === 'audio' ? '♫' : 'FILE'}</i>
                <b>{attachment.name}</b>
              </span>
            ))}
          </div>
        )}
        {message.role === 'user' && visualAttachments.length > 0 && (
          <MessageMediaGallery
            attachments={visualAttachments}
            messageId={message.id}
            variant="user"
            onSaveImage={onSaveImage}
          />
        )}
        {message.role === 'assistant' ? (
          <ErrorBoundary key={message.id}>
            <AssistantMessageContent content={message.text || ''} />
          </ErrorBoundary>
        ) : (
          (message.text || '').split('\n').map((line, index) => <p key={`${message.id}-${index}`}>{line || '\u00a0'}</p>)
        )}
        {message.role === 'assistant' && visualAttachments.length > 0 && (
          <MessageMediaGallery
            attachments={visualAttachments}
            messageId={message.id}
            variant="assistant"
            onSaveImage={onSaveImage}
          />
        )}
        {message.role === 'assistant' && message.artifact?.base64 && (
          <div
            className="content-card"
            style={{
              marginTop: 10,
              padding: '10px 12px',
              background: 'var(--surface-alt)',
              border: '1px solid var(--border)',
              borderRadius: 10,
              display: 'grid',
              gap: 8,
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
              <div>
                <strong>{message.artifact.filename}</strong>
                <small style={{ display: 'block', color: 'var(--muted)' }}>
                  Verified {String(message.artifact.format || '').toUpperCase()} · {(message.artifact.sizeBytes || 0).toLocaleString()} bytes
                </small>
              </div>
              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                <button
                  type="button"
                  className="button primary compact"
                  onClick={async () => {
                    try {
                      const saved = await saveGeneratedArtifact({
                        filename: message.artifact.filename,
                        base64: message.artifact.base64,
                        mimeType: message.artifact.mimeType,
                        trustedFolders,
                      })
                      if (saved?.saved) {
                        onSaveArtifactSuccess(saved.path)
                      }
                    } catch (err) {
                      onSaveArtifactError(err?.message || 'Save error')
                    }
                  }}
                >
                  <Download size={13} />
                  <span>Save to Computer</span>
                </button>
                <button
                  type="button"
                  className="button secondary compact"
                  onClick={() => onShareArtifact(message)}
                >
                  <Share2 size={13} />
                  <span>Share</span>
                </button>
              </div>
            </div>
            {message.artifact.previewText && (
              <details style={{ fontSize: '0.78rem' }}>
                <summary style={{ cursor: 'pointer', color: 'var(--muted)' }}>Preview content</summary>
                <pre style={{ margin: '6px 0 0', whiteSpace: 'pre-wrap', maxHeight: 200, overflowY: 'auto' }}>
                  {message.artifact.previewText}
                </pre>
              </details>
            )}
          </div>
        )}
        {message.role === 'assistant' && message.orchestration?.visibleToUser && message.orchestration?.steps?.length > 0 && (
          <details
            className="mymate-task-progress"
            style={{
              marginTop: 8,
              padding: '6px 10px',
              borderRadius: 8,
              border: '1px solid var(--border)',
              background: 'var(--surface-alt)',
              fontSize: '0.78rem',
            }}
          >
            <summary style={{ cursor: 'pointer', color: 'var(--muted)', userSelect: 'none' }}>
              {message.orchestration.summary || 'Task progress'}
            </summary>
            <ul style={{ margin: '6px 0 2px', paddingLeft: 16, display: 'flex', flexDirection: 'column', gap: 3 }}>
              {message.orchestration.steps.map((step) => (
                <li key={`${message.id}-${step.id}`} style={{ color: step.status === 'blocked' ? 'var(--danger)' : 'var(--muted)' }}>
                  <strong style={{ color: 'var(--text)', fontWeight: 500 }}>{step.label}</strong>
                  {step.detail ? ` — ${step.detail}` : ''}
                </li>
              ))}
            </ul>
          </details>
        )}
        {message.role === 'assistant' && message.sources?.length > 0 && (
          <div className="message-document-sources" aria-label="Verified sources used" style={{ marginTop: 8, display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
            <small>Sources:</small>
            {message.sources.map((source) => {
              const isWebUrl = /^https?:\/\//i.test(String(source.location || ''))
              const metaParts = [source.sourceName, source.publishedAt].filter(Boolean).join(' · ')
              return isWebUrl ? (
                <a
                  key={`${message.id}-${source.id}`}
                  className="mymate-tag"
                  href={source.location}
                  target="_blank"
                  rel="noopener noreferrer"
                  title={`${source.name}${metaParts ? ` (${metaParts})` : ''} — ${source.location}`}
                  style={{ textDecoration: 'none', color: 'inherit' }}
                >
                  {source.name}{metaParts ? ` · ${metaParts}` : ''} ↗
                </a>
              ) : (
                <span className="mymate-tag" key={`${message.id}-${source.id}`} title={`${source.name}, ${source.location}`}>
                  {source.name} · {source.location}
                </span>
              )
            })}
          </div>
        )}
        {message.role === 'assistant' && !message.streaming && (
          <div className="mymate-msg-meta">
            <button
              className="mymate-msg-action-btn"
              type="button"
              aria-label={isSpeakingThis ? 'Stop spoken answer' : 'Read this answer aloud'}
              onClick={() => onToggleSpeak(message.text, message.id)}
            >
              {isSpeakingThis ? <VolumeX size={13} /> : <Volume2 size={13} />}
              <span>{isSpeakingThis ? 'Stop speaking' : 'Listen'}</span>
            </button>
            <button
              className="mymate-msg-action-btn"
              type="button"
              aria-label="Share this response"
              onClick={() => onShareMessage(message)}
            >
              <Share2 size={13} />
              <span>Share</span>
            </button>
            <button
              className="mymate-msg-action-btn"
              type="button"
              aria-label="Save response as PDF"
              onClick={() => void onSavePdf(message)}
            >
              <FileDown size={13} />
              <span>PDF</span>
            </button>
          </div>
        )}
      </div>
    </article>
  )
})

function asUiMessages(conversation) {
  return conversation.messages
    .filter((message) => message.role === 'USER' || message.role === 'ASSISTANT')
    .map((message) => ({
      id: message.id,
      role: message.role.toLowerCase(),
      text: message.content,
      createdAt: message.createdAt,
      sources: Array.isArray(message.sources) ? message.sources : [],
      attachments: Array.isArray(message.attachments) ? message.attachments : [],
    }))
}

function pendingProposal(conversation) {
  const action = [...conversation.actions]
    .reverse()
    .find((item) => item.status === 'PENDING' && new Date(item.expiresAt) > new Date())
  if (!action) return null
  const proposalMessage = conversation.messages.find((message) => message.proposedAction?.id === action.id)
  return {
    remote: true,
    actionId: action.id,
    action: action.type,
    riskLevel: action.payload?.riskLevel || 'MEDIUM',
    data: action.payload,
    response: proposalMessage?.content || 'Review this proposed action.',
  }
}

function localOfflineReply(parsed, data) {
  const { tasks, reminders, habits } = data
  if (parsed.action === 'list_pending_tasks') {
    const list = tasks.filter((task) => !task.completed)
    return list.length
      ? list.slice(0, 8).map((task) => `• ${task.title}`).join('\n')
      : 'You have no pending tasks in the offline cache.'
  }
  if (parsed.action === 'list_today_tasks') {
    const list = tasks.filter((task) => !task.completed && task.dueDate === localDateKey())
    return list.length
      ? list.map((task) => `• ${task.title}${task.dueTime ? ` at ${task.dueTime}` : ''}`).join('\n')
      : 'You have no incomplete tasks due today in the offline cache.'
  }
  if (parsed.action === 'show_today_summary' || parsed.action === 'plan_day') {
    const today = localDateKey()
    const due = tasks.filter((task) => !task.completed && task.dueDate === today)
    const alerts = reminders.filter((item) => item.enabled && item.date === today)
    const completed = habits.filter((habit) => habit.completedDates.includes(today))
    return `Offline summary: ${due.length} task${due.length === 1 ? '' : 's'} due, ${alerts.length} reminder${alerts.length === 1 ? '' : 's'}, and ${completed.length} of ${habits.length} habits completed.`
  }
  if (parsed.action === 'read_unread_emails') {
    return 'Reading live email requires an online connection and an authorized Gmail or Outlook account in Settings -> Connected Accounts.'
  }
  return 'MAX is offline. Your cached tasks and notes are available to view, while AI conversations require a server connection.'
}

function conversationTime(value) {
  if (!value) return ''
  return new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit' }).format(new Date(value))
}

function asUiAttachment(attachment) {
  return {
    kind: attachment.kind,
    name: attachment.name,
    size: attachment.size,
    preview: attachment.kind === 'image' ? attachment.dataUrl : null,
  }
}

function formatProposalDate(value) {
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return value
  return new Intl.DateTimeFormat(undefined, {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    hour: 'numeric',
    minute: '2-digit',
  }).format(date)
}

function ProposalDetails({ data }) {
  if (Array.isArray(data?.reminders)) {
    return (
      <div className="proposal-reminder-list">
        {data.reminders.map((reminder, index) => (
          <article key={`${reminder.title}-${reminder.scheduledAt}-${index}`}>
            <span>{index + 1}</span>
            <div>
              <strong>{reminder.title}</strong>
              <small>{formatProposalDate(reminder.scheduledAt)} · {String(reminder.repeat || 'weekly').toLowerCase()}</small>
              {reminder.description && <p>{reminder.description}</p>}
            </div>
          </article>
        ))}
      </div>
    )
  }
  return (
    <div className="proposal-fields">
      {Object.entries(data || {})
        .filter(([, value]) => value !== '' && value !== null && (!Array.isArray(value) || value.length))
        .map(([key, value]) => (
          <span key={key}>
            <small>{key.replace(/([A-Z])/g, ' $1')}</small>
            <strong>{Array.isArray(value) ? value.join(', ') : String(value)}</strong>
          </span>
        ))}
    </div>
  )
}

export default function AssistantPageCloud({
  initialPrompt = '',
  initialRequest = null,
  activeConversationId: externalConversationId = null,
  activeProjectId: externalProjectId = '',
  providerStatus: externalProviderStatus = null,
  newChatToken = 0,
  refreshToken = 0,
  onPromptConsumed,
  onConversationChange,
  onProjectChange,
  onProviderStatusChange,
  onHistoryMutated,
  onClearCurrentConversation,
}) {
  const data = useAppData()
  const { settings, syncState, actions, projects } = data
  const [input, setInput] = useState('')
  const [messages, setMessages] = useState([])
  const [activeConversationId, setActiveConversationId] = useState(externalConversationId || null)
  const [selectedProjectId, setSelectedProjectId] = useState(externalProjectId || '')
  const [localProviderStatus, setLocalProviderStatus] = useState(externalProviderStatus)
  const providerStatus = externalProviderStatus || localProviderStatus
  const [modelSelection, setModelSelection] = useState(() => (
    settings?.defaultProvider && settings.defaultProvider !== 'auto' && settings?.defaultModel
      ? `${settings.defaultProvider}:${settings.defaultModel}`
      : settings?.defaultProvider && settings.defaultProvider !== 'auto'
        ? `${settings.defaultProvider}:auto`
        : 'auto'
  ))
  const [refreshingModels, setRefreshingModels] = useState(false)
  const [attachments, setAttachments] = useState([])
  const [pendingAttachments, setPendingAttachments] = useState([])
  const [documents, setDocuments] = useState([])
  const [selectedDocumentIds, setSelectedDocumentIds] = useState([])
  const [libraryOpen, setLibraryOpen] = useState(false)
  const [libraryLoading, setLibraryLoading] = useState(false)
  const [attachmentError, setAttachmentError] = useState('')
  const [attachmentLoading, setAttachmentLoading] = useState(false)
  const [composerDragging, setComposerDragging] = useState(false)
  const [inputOrigin, setInputOrigin] = useState('typed')
  const [pendingVoiceRequest, setPendingVoiceRequest] = useState('')
  const [proposal, setProposal] = useState(null)
  const [trustedFolderPrompt, setTrustedFolderPrompt] = useState(null)
  const [trustedFolderBusy, setTrustedFolderBusy] = useState(false)
  const [planBlocks, setPlanBlocks] = useState(null)
  const [pendingDocumentDelete, setPendingDocumentDelete] = useState(null)
  const [pendingClearLocalChat, setPendingClearLocalChat] = useState(false)
  const [shareTarget, setShareTarget] = useState(null)
  const [busy, setBusy] = useState(false)
  const [processingLabel, setProcessingLabel] = useState('')
  const [pausedAgentCycle, setPausedAgentCycle] = useState(null)
  const [walkAndTalkEnabled, setWalkAndTalkEnabled] = useState(false)
  const [walkRestartToken, setWalkRestartToken] = useState(0)
  const [wakeWordState, setWakeWordState] = useState('off')
  const [wakeWordError, setWakeWordError] = useState('')
  const walkAndTalkRef = useRef(false)
  const pauseRequestedRef = useRef(false)
  const wakeControllerRef = useRef(null)
  const stopSpeakingRef = useRef(() => {})
  const activeRequestRef = useRef(null)
  const activeDesktopRunIdRef = useRef(null)
  const pendingAgentCycleRef = useRef(null)
  const chatHistoryRef = useRef(null)
  const attachmentInputRef = useRef(null)
  const inputRef = useRef(null)
  const lastNewChatTokenRef = useRef(newChatToken)
  const lastRefreshTokenRef = useRef(refreshToken)

  const stopGeneration = useCallback(() => {
    stopSpeakingRef.current?.()
    pauseRequestedRef.current = false
    pendingAgentCycleRef.current = null
    setPausedAgentCycle(null)
    if (activeDesktopRunIdRef.current) {
      void cancelDesktopAgentRun(activeDesktopRunIdRef.current)
      activeDesktopRunIdRef.current = null
    }
    if (!activeRequestRef.current) return
    activeRequestRef.current.abort()
    activeRequestRef.current = null
  }, [])

  const pauseAgentWorkflow = useCallback(() => {
    pauseRequestedRef.current = true
    if (pendingAgentCycleRef.current) {
      setPausedAgentCycle({
        ...pendingAgentCycleRef.current,
        pausedAt: new Date().toISOString(),
      })
    }
    if (activeDesktopRunIdRef.current) {
      void cancelDesktopAgentRun(activeDesktopRunIdRef.current)
      activeDesktopRunIdRef.current = null
    }
    if (activeRequestRef.current) {
      activeRequestRef.current.abort()
      activeRequestRef.current = null
    }
  }, [])

  useEffect(() => () => {
    if (activeDesktopRunIdRef.current) {
      void cancelDesktopAgentRun(activeDesktopRunIdRef.current)
      activeDesktopRunIdRef.current = null
    }
    activeRequestRef.current?.abort()
    activeRequestRef.current = null
  }, [])

  useEffect(() => subscribeDesktopAgentProgress((info) => {
    if (!info?.runId || info.runId !== activeDesktopRunIdRef.current) return
    const stepNum = Math.min(MAX_TOOL_STEPS, (pendingAgentCycleRef.current?.observations?.length || 0) + 1)
    if (info.detail) {
      setProcessingLabel(`Step ${stepNum}/${MAX_TOOL_STEPS} · ${info.detail}…`)
    }
  }), [])

  useEffect(() => {
    const unsubscribe = window.mymateDesktop?.onRuntimeWarning?.((warning) => {
      if (warning?.message) {
        setMessages((current) => [...current, { id: `runtime-${Date.now()}`, role: 'assistant', text: `Runtime notice: ${warning.message}` }])
      }
    })
    return () => unsubscribe?.()
  }, [])

  useEffect(() => {
    const unsub = window.mymateDesktop?.onTrayFocusComposer?.(() => {
      inputRef.current?.focus()
    })
    return () => unsub?.()
  }, [])

  useEffect(() => {
    if (!settings?.wakeWordEnabled || !isLocalWakeWordSupported()) {
      wakeControllerRef.current?.stop()
      wakeControllerRef.current = null
      setWakeWordState('off')
      setWakeWordError('')
      return undefined
    }
    const ctrl = createWakeWordController({
      onStateChange: (next) => setWakeWordState(next),
      onError: (msg) => setWakeWordError(msg),
      onWake: (trailingCommand) => {
        setWakeWordError('')
        if (trailingCommand && trailingCommand.length >= 3) {
          setInput(trailingCommand)
          setInputOrigin('voice')
          setPendingVoiceRequest(trailingCommand)
        } else {
          voiceAssistant.clearStatus()
          voiceAssistant.startRecording()
        }
      },
    })
    wakeControllerRef.current = ctrl
    void ctrl.start()
    return () => {
      ctrl.stop()
      wakeControllerRef.current = null
    }
  }, [settings?.wakeWordEnabled])
  const modelOptions = useMemo(() => assistantModelOptions(providerStatus), [providerStatus])
  const modelGroups = useMemo(() => assistantModelGroups(providerStatus), [providerStatus])
  const selectedModel = useMemo(
    () => ({
      ...resolveAssistantModelSelection(modelOptions, modelSelection),
      projectId: selectedProjectId || null,
    }),
    [modelOptions, modelSelection, selectedProjectId],
  )
  const selectedDocuments = useMemo(
    () => selectedDocumentIds.map((id) => documents.find((document) => document.id === id)).filter(Boolean),
    [documents, selectedDocumentIds],
  )

  const handleVoiceTranscript = useCallback((text) => {
    setInput(text)
    setInputOrigin('voice')
    setPendingVoiceRequest(text)
  }, [])

  const handleSpeakingEnd = useCallback(() => {
    if (walkAndTalkRef.current) setWalkRestartToken((current) => current + 1)
  }, [])

  const voiceAssistant = useVoiceAssistant({
    online: syncState.status === 'online',
    voice: settings.assistantVoice,
    voiceRepliesEnabled: settings.voiceRepliesEnabled,
    voiceSpeed: settings.voiceSpeed ?? 1,
    microphoneDeviceId: settings.microphoneDeviceId,
    onTranscript: handleVoiceTranscript,
    onSpeakingEnd: handleSpeakingEnd,
  })
  stopSpeakingRef.current = voiceAssistant.stopSpeaking
  const voiceBusy = ['requesting', 'recording', 'transcribing'].includes(voiceAssistant.state)
  const voiceStatusVisible = voiceAssistant.state !== 'idle' || Boolean(voiceAssistant.error)

  const stopWalkAndTalk = useCallback(() => {
    walkAndTalkRef.current = false
    setWalkAndTalkEnabled(false)
    voiceAssistant.stopSpeaking()
    voiceAssistant.cancelRecording()
    voiceAssistant.clearStatus()
  }, [voiceAssistant.cancelRecording, voiceAssistant.clearStatus, voiceAssistant.stopSpeaking])

  const dismissVoiceOverlay = useCallback(() => {
    walkAndTalkRef.current = false
    setWalkAndTalkEnabled(false)
    voiceAssistant.stopSpeaking()
    voiceAssistant.cancelRecording()
    voiceAssistant.clearStatus()
  }, [voiceAssistant.cancelRecording, voiceAssistant.clearStatus, voiceAssistant.stopSpeaking])

  const toggleWalkAndTalk = useCallback(() => {
    if (walkAndTalkRef.current) {
      stopWalkAndTalk()
      return
    }
    walkAndTalkRef.current = true
    setWalkAndTalkEnabled(true)
    voiceAssistant.clearStatus()
    voiceAssistant.startRecording()
  }, [stopWalkAndTalk, voiceAssistant.clearStatus, voiceAssistant.startRecording])

  useEffect(() => {
    if (!wakeControllerRef.current?.isActive()) return
    if (busy || voiceBusy || Boolean(voiceAssistant.speakingId)) {
      wakeControllerRef.current.pause()
    } else {
      wakeControllerRef.current.resume()
    }
  }, [busy, voiceBusy, voiceAssistant.speakingId])

  useEffect(() => {
    if (!walkAndTalkEnabled || !walkRestartToken || busy || voiceBusy || voiceAssistant.speakingId) return undefined
    const timer = setTimeout(() => {
      if (!walkAndTalkRef.current) return
      voiceAssistant.clearStatus()
      voiceAssistant.startRecording()
    }, 450)
    return () => clearTimeout(timer)
  }, [busy, voiceAssistant.clearStatus, voiceAssistant.speakingId, voiceAssistant.startRecording, voiceBusy, walkAndTalkEnabled, walkRestartToken])

  const addAssistantMessage = useCallback((text) => {
    setMessages((current) => [...current, {
      id: `assistant-${Date.now()}-${Math.random()}`,
      role: 'assistant',
      text,
    }])
  }, [])

  const updateProviderStatus = useCallback((nextStatus) => {
    setLocalProviderStatus(nextStatus)
    onProviderStatusChange?.(nextStatus)
  }, [onProviderStatusChange])

  const loadHistory = useCallback(async () => {
    onHistoryMutated?.()
  }, [onHistoryMutated])

  const refreshModelsCatalog = useCallback(async () => {
    if (syncState.status !== 'online' || refreshingModels) return
    setRefreshingModels(true)
    try {
      updateProviderStatus(await assistantApi.refreshModels())
    } catch {
      // Keep existing catalog on transient discovery failures
    } finally {
      setRefreshingModels(false)
    }
  }, [refreshingModels, syncState.status, updateProviderStatus])

  const loadProviderStatus = useCallback(async () => {
    if (syncState.status !== 'online' || externalProviderStatus) return
    try {
      updateProviderStatus(await assistantApi.status())
    } catch {
      updateProviderStatus(null)
    }
  }, [externalProviderStatus, syncState.status, updateProviderStatus])

  const loadDocuments = useCallback(async () => {
    if (syncState.status !== 'online') return
    setLibraryLoading(true)
    try {
      setDocuments(await assistantApi.documents(selectedProjectId || null))
    } catch {
      setDocuments([])
    } finally {
      setLibraryLoading(false)
    }
  }, [selectedProjectId, syncState.status])

  const openConversation = useCallback(async (id) => {
    if (!id || busy) return
    setBusy(true)
    try {
      const conversation = await assistantApi.conversation(id)
      setActiveConversationId(conversation.id)
      onConversationChange?.(conversation.id)
      setSelectedProjectId(conversation.projectId || '')
      onProjectChange?.(conversation.projectId || '')
      setMessages(asUiMessages(conversation))
      setProposal(pendingProposal(conversation))
    } catch (error) {
      addAssistantMessage(error.message)
    } finally {
      setBusy(false)
    }
  }, [addAssistantMessage, busy, onConversationChange])

  const startNewConversation = useCallback(() => {
    if (busy) stopGeneration()
    setActiveConversationId(null)
    onConversationChange?.(null)
    setMessages([])
    setProposal(null)
    setInput('')
    setInputOrigin('typed')
    setPendingVoiceRequest('')
    setAttachments([])
    setPendingAttachments([])
    setSelectedDocumentIds([])
    setLibraryOpen(false)
    setAttachmentError('')
    walkAndTalkRef.current = false
    setWalkAndTalkEnabled(false)
    voiceAssistant.clearStatus()
    voiceAssistant.stopSpeaking()
  }, [busy, onConversationChange, stopGeneration, voiceAssistant.clearStatus, voiceAssistant.stopSpeaking])

  useEffect(() => {
    if (newChatToken !== lastNewChatTokenRef.current) {
      lastNewChatTokenRef.current = newChatToken
      startNewConversation()
    }
  }, [newChatToken, startNewConversation])

  useEffect(() => {
    if (refreshToken === lastRefreshTokenRef.current) return
    lastRefreshTokenRef.current = refreshToken
    if (syncState.status === 'online') {
      void loadDocuments()
      if (activeConversationId && !busy) {
        void assistantApi.conversation(activeConversationId)
          .then((conversation) => {
            setMessages(asUiMessages(conversation))
            setProposal(pendingProposal(conversation))
          })
          .catch(() => {})
      }
    }
  }, [activeConversationId, busy, loadDocuments, refreshToken, syncState.status])

  useEffect(() => {
    setSelectedProjectId(externalProjectId || '')
  }, [externalProjectId])

  useEffect(() => {
    if (externalConversationId && externalConversationId !== activeConversationId) {
      openConversation(externalConversationId)
    }
  }, [activeConversationId, externalConversationId, openConversation])

  const handleFiles = useCallback(async (fileList) => {
    const files = Array.from(fileList || [])
    if (!files.length || busy || attachmentLoading) return
    setAttachmentError('')
    const selectionError = validateAttachmentSelection(attachments, files)
    if (selectionError) {
      setAttachmentError(selectionError)
      return
    }
    const fileError = files.map(validateAssistantFile).find(Boolean)
    if (fileError) {
      setAttachmentError(fileError)
      return
    }
    const pending = files.map((file, index) => ({
      id: `attachment-${Date.now()}-${index}`,
      name: file.name,
      status: 'Preparing file…',
      progress: null,
    }))
    const pendingIds = new Set(pending.map((attachment) => attachment.id))
    setPendingAttachments((current) => [...current, ...pending])
    setAttachmentLoading(true)
    try {
      const prepared = await Promise.all(files.map(async (file, index) => {
        const attachment = await prepareAssistantAttachment(file, (percent, status) => {
          setPendingAttachments((current) => current.map((item) => (
            item.id === pending[index].id ? { ...item, progress: percent, status } : item
          )))
        })
        const status = attachment.kind === 'text'
          ? attachment.pageImages?.length
            ? `Reading ${attachment.pageImages.length} scanned page${attachment.pageImages.length === 1 ? '' : 's'}…`
            : 'Saving to Files…'
          : 'Finishing preview…'
        setPendingAttachments((current) => current.map((item) => (
          item.id === pending[index].id ? { ...item, status, progress: 100 } : item
        )))
        return attachment
      }))
      const persistentFiles = prepared.filter((attachment) => attachment.kind === 'text')
      const transientFiles = prepared.filter((attachment) => attachment.kind !== 'text')
      const storedDocuments = await Promise.all(persistentFiles.map((document) => assistantApi.addDocument(document, selectedModel)))
      if (storedDocuments.length) {
        setDocuments((current) => {
          const incomingIds = new Set(storedDocuments.map((document) => document.id))
          return [...storedDocuments, ...current.filter((document) => !incomingIds.has(document.id))]
        })
        setSelectedDocumentIds((current) => [...new Set([
          ...current,
          ...storedDocuments.map((document) => document.id),
        ])].slice(0, 10))
      }
      setAttachments((current) => {
        const error = validateAttachmentSelection(current, transientFiles)
        if (error) {
          setAttachmentError(error)
          return current
        }
        return [...current, ...transientFiles]
      })
    } catch (error) {
      setAttachmentError(error.message)
    } finally {
      setPendingAttachments((current) => current.filter((attachment) => !pendingIds.has(attachment.id)))
      setAttachmentLoading(false)
    }
  }, [attachmentLoading, attachments, busy, selectedModel])

  useEffect(() => {
    const history = chatHistoryRef.current
    if (!history) return undefined
    const frame = requestAnimationFrame(() => {
      history.scrollTo({
        top: history.scrollHeight,
        behavior: messages.length > 1 ? 'smooth' : 'auto',
      })
    })
    return () => cancelAnimationFrame(frame)
  }, [messages, proposal, busy])

  useEffect(() => {
    loadProviderStatus()
    loadDocuments()
  }, [loadDocuments, loadProviderStatus])

  const streamTurnWithProgress = useCallback(async ({
    message,
    conversationId,
    userMessageId = null,
    turnAttachments = [],
    turnDocumentIds = [],
    requestSelection,
    controller,
  }) => {
    const streamingId = `assistant-stream-${Date.now()}-${Math.random().toString(16).slice(2)}`
    let bufferedDelta = ''
    let deltaRafId = 0
    let firstTokenFlushed = false
    const flushStreamDeltas = () => {
      deltaRafId = 0
      if (!bufferedDelta || controller.signal.aborted) return
      const chunk = bufferedDelta
      bufferedDelta = ''
      setMessages((current) => {
        const idx = current.findIndex((m) => m.id === streamingId)
        if (idx === -1) {
          return [...current, { id: streamingId, role: 'assistant', text: chunk, streaming: true }]
        }
        const next = current.slice()
        next[idx] = { ...current[idx], text: `${current[idx].text}${chunk}` }
        return next
      })
    }

    try {
      const result = await assistantApi.stream(
        message,
        conversationId,
        turnAttachments,
        requestSelection,
        turnDocumentIds,
        {
          signal: controller.signal,
          onDelta: (delta) => {
            if (!delta || controller.signal.aborted) return
            bufferedDelta += delta
            if (!firstTokenFlushed) {
              firstTokenFlushed = true
              flushStreamDeltas()
              return
            }
            if (!deltaRafId && typeof globalThis.requestAnimationFrame === 'function') {
              deltaRafId = globalThis.requestAnimationFrame(flushStreamDeltas)
            } else if (!deltaRafId) {
              flushStreamDeltas()
            }
          },
        },
      )
      if (deltaRafId && typeof globalThis.cancelAnimationFrame === 'function') {
        globalThis.cancelAnimationFrame(deltaRafId)
      }
      flushStreamDeltas()
      if (controller.signal.aborted) {
        setMessages((current) => current.filter((m) => m.id !== streamingId))
        return { aborted: true }
      }
      if (result.assistantStatus) updateProviderStatus(result.assistantStatus)
      setActiveConversationId(result.conversationId)
      onConversationChange?.(result.conversationId)
      const replyMessageId = `assistant-${Date.now()}`
      const finalAssistantMsg = {
        id: replyMessageId,
        role: 'assistant',
        text: result.reply,
        sources: result.sources || [],
        attachments: Array.isArray(result.attachments) ? result.attachments : [],
        orchestration: result.orchestration || null,
        artifact: result.generatedArtifact || null,
      }
      setMessages((current) => {
        let next = current
        if (userMessageId && Array.isArray(result.userAttachments) && result.userAttachments.length) {
          next = next.map((m) => (m.id === userMessageId ? { ...m, attachments: result.userAttachments } : m))
        }
        const hasStream = next.some((m) => m.id === streamingId)
        if (hasStream) {
          return next.map((m) => (m.id === streamingId ? finalAssistantMsg : m))
        }
        return [...next, finalAssistantMsg]
      })
      return { aborted: false, result, replyMessageId }
    } catch (error) {
      if (deltaRafId && typeof globalThis.cancelAnimationFrame === 'function') {
        globalThis.cancelAnimationFrame(deltaRafId)
      }
      setMessages((current) => current.filter((m) => m.id !== streamingId))
      throw error
    }
  }, [onConversationChange, updateProviderStatus])

  const executeConfirmedStep = useCallback(async ({
    remoteProposal,
    activeSettings,
    stepNumber,
    controller,
    silentConfirm = false,
  }) => {
    const confirmed = await assistantApi.confirm(remoteProposal.actionId, silentConfirm ? { silent: true } : undefined)
    let outcome = null
    let execError = null
    if (confirmed?.desktopAction) {
      const actionType = confirmed.desktopAction.type || remoteProposal.action
      const runId = `chat-run-${Date.now()}-${stepNumber}`
      activeDesktopRunIdRef.current = runId
      try {
        outcome = await executeApprovedDesktopAction(confirmed.desktopAction, activeSettings, {
          runId,
          signal: controller.signal,
          timeoutMs: 35_000,
        })
        await agentApi.recordAudit({
          actionType,
          target: outcome.label ? String(outcome.label).slice(0, 500) : null,
          riskLevel: remoteProposal.riskLevel || 'LOW',
          status: outcome.executed ? 'EXECUTED' : 'FAILED',
          payload: outcome,
          resultSummary: `${silentConfirm ? 'Standing step' : 'Approved'}: ${outcome.label || actionType}`.slice(0, 1000),
        }).catch(() => {})
      } catch (error) {
        execError = error
        await agentApi.recordAudit({
          actionType,
          target: confirmed.desktopAction.path || confirmed.desktopAction.application || confirmed.desktopAction.url || null,
          riskLevel: remoteProposal.riskLevel || 'LOW',
          status: 'FAILED',
          resultSummary: `Failed ${actionType}`,
          error: String(error.message || 'Execution failed').slice(0, 1000),
        }).catch(() => {})
      } finally {
        if (activeDesktopRunIdRef.current === runId) activeDesktopRunIdRef.current = null
      }
    }
    const observation = confirmed?.serverToolObservation
      ? buildClientToolObservation(
        stepNumber,
        confirmed.serverToolObservation.actionType || remoteProposal.action,
        { serverToolObservation: confirmed.serverToolObservation },
        null,
      )
      : buildClientToolObservation(
        stepNumber,
        confirmed?.desktopAction?.type || remoteProposal.action,
        outcome,
        execError,
      )
    const fingerprint = clientActionFingerprint(remoteProposal.action, remoteProposal.data)
    return { confirmed, outcome, execError, observation, fingerprint }
  }, [])

  const processProposalAndLoop = useCallback(async ({
    initialResult,
    originalPrompt,
    activeSettings,
    speakReply,
    controller,
    initialObservations = [],
    initialFingerprints = [],
  }) => {
    let currentResult = initialResult
    const observations = [...initialObservations]
    const fingerprints = [...initialFingerprints]
    let lastSpeakReplyId = `assistant-${Date.now()}`

    while (!controller.signal.aborted) {
      if (currentResult?.requiresTrustedFolder) {
        setTrustedFolderPrompt({
          prompt: originalPrompt,
          reason: 'Choose a Trusted Folder so MAX can safely inspect files or run checks inside it.',
        })
      }

      if (!currentResult?.requiresConfirmation || !currentResult?.proposedAction) {
        pendingAgentCycleRef.current = null
        if (speakReply && currentResult?.reply) {
          if (walkAndTalkRef.current) voiceAssistant.speak(currentResult.reply, lastSpeakReplyId)
          else voiceAssistant.speakReply(currentResult.reply, lastSpeakReplyId)
        }
        return
      }

      const candidateProposal = {
        remote: true,
        actionId: currentResult.proposedAction.id,
        action: currentResult.proposedAction.type,
        riskLevel: currentResult.proposedAction.riskLevel || 'MEDIUM',
        permissionCategory: currentResult.proposedAction.permissionCategory || 'high_risk',
        autoExecute: Boolean(currentResult.proposedAction.autoExecute),
        data: currentResult.proposedAction.payload,
        response: currentResult.reply,
      }
      const fp = clientActionFingerprint(candidateProposal.action, candidateProposal.data)
      if ((fp && fingerprints.includes(fp)) || observations.length >= MAX_TOOL_STEPS) {
        pendingAgentCycleRef.current = null
        setProposal(null)
        return
      }

      if (!shouldAutoRunProposal(candidateProposal, activeSettings)) {
        pendingAgentCycleRef.current = {
          prompt: originalPrompt,
          conversationId: currentResult.conversationId,
          observations: [...observations],
          fingerprints: [...fingerprints],
          speakReply,
        }
        setProposal(candidateProposal)
        return
      }

      const stepNumber = observations.length + 1
      pendingAgentCycleRef.current = {
        prompt: originalPrompt,
        conversationId: currentResult.conversationId,
        observations: [...observations],
        fingerprints: [...fingerprints],
        speakReply,
      }
      setProposal(null)
      setProcessingLabel(`Step ${stepNumber}/${MAX_TOOL_STEPS} · ${candidateProposal.action.replaceAll('_', ' ').toLowerCase()}…`)

      const stepOutcome = await executeConfirmedStep({
        remoteProposal: candidateProposal,
        activeSettings,
        stepNumber,
        controller,
        silentConfirm: true,
      })

      if (stepOutcome.execError && isTrustedFolderMissingError(stepOutcome.execError)) {
        setTrustedFolderPrompt({
          prompt: originalPrompt,
          reason: stepOutcome.execError.message,
        })
        addAssistantMessage(`Trusted folder needed: ${stepOutcome.execError.message}`)
        return
      }

      if (stepOutcome.fingerprint) fingerprints.push(stepOutcome.fingerprint)
      observations.push(stepOutcome.observation)
      pendingAgentCycleRef.current = {
        prompt: originalPrompt,
        conversationId: currentResult.conversationId,
        observations: [...observations],
        fingerprints: [...fingerprints],
        speakReply,
      }

      if (!shouldFeedToolObservationBack(candidateProposal.action)) {
        const conversation = await assistantApi.conversation(currentResult.conversationId)
        setMessages(asUiMessages(conversation))
        if (stepOutcome.execError) {
          addAssistantMessage(`Could not open ${stepOutcome.confirmed?.desktopAction?.displayName || stepOutcome.confirmed?.desktopAction?.application || 'that target'}: ${stepOutcome.execError.message}`)
        } else if (
          stepOutcome.outcome
          && (!stepOutcome.outcome.executed
            || (stepOutcome.outcome.launchedAs === 'website' && candidateProposal.action === 'OPEN_APPLICATION'))
        ) {
          addAssistantMessage(formatDesktopOutcomeReply(stepOutcome.outcome, candidateProposal.action))
        }
        pendingAgentCycleRef.current = null
        return
      }

      if (controller.signal.aborted || pauseRequestedRef.current) {
        if (pauseRequestedRef.current) {
          setPausedAgentCycle({
            prompt: originalPrompt,
            conversationId: currentResult.conversationId,
            observations: [...observations],
            fingerprints: [...fingerprints],
            speakReply,
          })
        }
        return
      }

      setProcessingLabel(`Step ${stepNumber}/${MAX_TOOL_STEPS} · Reasoning on tool output…`)
      const resolvedLocation = await resolvePermittedLocation(activeSettings, originalPrompt)
      const nextTurn = await streamTurnWithProgress({
        message: originalPrompt,
        conversationId: currentResult.conversationId,
        requestSelection: {
          ...selectedModel,
          spokenMode: Boolean(speakReply),
          location: resolvedLocation,
          toolObservations: observations,
          executedActionFingerprints: fingerprints,
        },
        controller,
      })
      if (nextTurn.aborted) return
      currentResult = nextTurn.result
      lastSpeakReplyId = nextTurn.replyMessageId
    }
  }, [addAssistantMessage, executeConfirmedStep, selectedModel, streamTurnWithProgress, voiceAssistant])

  const run = useCallback(async (command, { speakReply = false, attachments: providedAttachments, documentIds: providedDocumentIds, settingsOverride = null } = {}) => {
    const activeSettings = settingsOverride || settings
    const queuedAttachments = providedAttachments ?? attachments
    const queuedDocumentIds = providedDocumentIds ?? selectedDocumentIds
    const queuedDocuments = queuedDocumentIds.map((id) => documents.find((document) => document.id === id)).filter(Boolean)
    const value = command.trim() || (queuedAttachments.length || queuedDocumentIds.length
      ? 'Please analyze the selected files and provide the most useful result.'
      : '')
    if (!value || busy || attachmentLoading || voiceBusy) return
    const parsed = parseAssistantCommand(value)
    setTrustedFolderPrompt(null)
    setPausedAgentCycle(null)
    pauseRequestedRef.current = false
    pendingAgentCycleRef.current = null
    const clientUserMessageId = `user-${Date.now()}`
    setMessages((current) => [...current, {
      id: clientUserMessageId,
      role: 'user',
      text: value,
      attachments: [
        ...queuedDocuments.map((document) => ({ kind: 'document', name: document.name, size: document.byteSize })),
        ...queuedAttachments.map(asUiAttachment),
      ],
    }])
    setInput('')
    setInputOrigin('typed')
    setAttachments([])
    setAttachmentError('')
    if (speakReply) voiceAssistant.clearStatus()

    if (syncState.status !== 'online') {
      addAssistantMessage(queuedAttachments.length || queuedDocumentIds.length
        ? 'Attachments require an online connection to the MAX server. The files were not processed.'
        : localOfflineReply(parsed, data))
      return
    }

    const fileCount = queuedAttachments.length + queuedDocumentIds.length
    setProcessingLabel(fileCount
      ? `Searching ${fileCount === 1 ? (queuedDocuments[0]?.name || queuedAttachments[0]?.name || 'file') : `${fileCount} files`}…`
      : 'Thinking…')
    const controller = new AbortController()
    activeRequestRef.current?.abort()
    activeRequestRef.current = controller
    setBusy(true)
    if (speakReply) voiceAssistant.markAiResponding?.()
    let bgTaskId = null
    let bgTaskDone = false
    void registerDesktopBackgroundTask({
      title: value.slice(0, 72),
      detail: 'Running AI request',
      source: speakReply ? 'voice' : 'chat',
    }).then((task) => {
      bgTaskId = task?.id || null
      if (bgTaskDone && bgTaskId) {
        void updateDesktopBackgroundTask(bgTaskId, { status: 'completed', detail: 'Reply delivered.' })
      }
    }).catch(() => {})

    try {
      const resolvedLocation = await resolvePermittedLocation(activeSettings, value)
      const requestSelection = {
        ...selectedModel,
        spokenMode: Boolean(speakReply),
        location: resolvedLocation,
      }
      const turn = await streamTurnWithProgress({
        message: value,
        conversationId: activeConversationId,
        userMessageId: clientUserMessageId,
        turnAttachments: queuedAttachments,
        turnDocumentIds: queuedDocumentIds,
        requestSelection,
        controller,
      })
      bgTaskDone = true
      if (turn.aborted) {
        if (bgTaskId) void updateDesktopBackgroundTask(bgTaskId, { status: 'cancelled', detail: 'Stopped by user.' })
        return
      }
      const { result } = turn
      if (bgTaskId) {
        void updateDesktopBackgroundTask(bgTaskId, {
          status: 'completed',
          detail: result.requiresConfirmation ? 'Action proposal ready for your confirmation.' : 'Reply delivered.',
        })
      }
      if (result.documents?.length) {
        setDocuments((current) => {
          const incomingIds = new Set(result.documents.map((document) => document.id))
          return [...result.documents, ...current.filter((document) => !incomingIds.has(document.id))]
        })
        setSelectedDocumentIds((current) => [...new Set([
          ...current,
          ...result.documents.map((document) => document.id),
        ])].slice(0, 10))
      }
      await processProposalAndLoop({
        initialResult: result,
        originalPrompt: value,
        activeSettings,
        speakReply,
        controller,
      })
      if (parsed.action === 'plan_day') setPlanBlocks(buildDailyPlan(data))
      loadHistory().catch(() => {})
    } catch (error) {
      bgTaskDone = true
      if (bgTaskId) {
        void updateDesktopBackgroundTask(bgTaskId, {
          status: error?.aborted || controller.signal.aborted ? 'cancelled' : 'failed',
          detail: error?.aborted || controller.signal.aborted ? 'Generation stopped.' : (error?.message || 'Request failed'),
        })
      }
      if (error?.aborted || error?.code === 'REQUEST_CANCELLED' || controller.signal.aborted) {
        if (pauseRequestedRef.current && pendingAgentCycleRef.current) {
          setPausedAgentCycle({
            ...pendingAgentCycleRef.current,
            pausedAt: new Date().toISOString(),
          })
        } else {
          addAssistantMessage('Generation stopped.')
        }
      } else {
        addAssistantMessage(error.message)
      }
      if (walkAndTalkRef.current) {
        walkAndTalkRef.current = false
        setWalkAndTalkEnabled(false)
      }
    } finally {
      if (activeRequestRef.current === controller) activeRequestRef.current = null
      activeDesktopRunIdRef.current = null
      setBusy(false)
      setProcessingLabel('')
      voiceAssistant.markLifecycleIdle?.()
    }
  }, [activeConversationId, addAssistantMessage, attachmentLoading, attachments, busy, data, documents, loadHistory, processProposalAndLoop, selectedDocumentIds, selectedModel, settings, streamTurnWithProgress, syncState.status, voiceAssistant, voiceBusy])

  useEffect(() => {
    if (!pendingVoiceRequest || voiceBusy) return
    const request = pendingVoiceRequest
    setPendingVoiceRequest('')
    voiceAssistant.clearStatus()
    setInput('')
    run(request, { speakReply: true })
  }, [pendingVoiceRequest, run, voiceAssistant.clearStatus, voiceBusy])

  useEffect(() => {
    const request = initialRequest || (initialPrompt
      ? { prompt: initialPrompt, attachments: [], speakReply: false }
      : null)
    if (request?.projectId !== undefined && request?.projectId !== null) {
      setSelectedProjectId(request.projectId)
    }
    if (Array.isArray(request?.documentIds) && request.documentIds.length) {
      setSelectedDocumentIds(request.documentIds)
    }
    if (request?.conversationId) {
      openConversation(request.conversationId)
      onPromptConsumed?.()
      return
    }
    if (request?.startVoice) {
      voiceAssistant.clearStatus()
      voiceAssistant.startRecording()
      onPromptConsumed?.()
      return
    }
    if (!request || (!request.prompt && !request.attachments?.length)) {
      if (request && (request.projectId || request.documentIds?.length)) {
        onPromptConsumed?.()
      }
      return
    }
    if (request.walkAndTalk) {
      walkAndTalkRef.current = true
      setWalkAndTalkEnabled(true)
    }
    run(request.prompt || '', {
      attachments: request.attachments || [],
      documentIds: request.documentIds || undefined,
      speakReply: Boolean(request.speakReply || request.walkAndTalk),
    })
    onPromptConsumed?.()
  }, [initialPrompt, initialRequest?.id])

  const confirm = async () => {
    if (!proposal?.remote || busy) return
    const activeProposal = proposal
    const cycle = pendingAgentCycleRef.current || {
      prompt: activeProposal.response || 'Continue from verified desktop execution result.',
      conversationId: activeConversationId,
      observations: [],
      fingerprints: [],
      speakReply: false,
    }
    const stepNumber = cycle.observations.length + 1
    const controller = new AbortController()
    activeRequestRef.current?.abort()
    activeRequestRef.current = controller
    setBusy(true)
    setProcessingLabel(`Step ${stepNumber}/${MAX_TOOL_STEPS} · Executing approved ${activeProposal.action.replaceAll('_', ' ').toLowerCase()}…`)
    try {
      const stepOutcome = await executeConfirmedStep({
        remoteProposal: activeProposal,
        activeSettings: settings,
        stepNumber,
        controller,
        silentConfirm: false,
      })
      setProposal(null)

      if (stepOutcome.execError && isTrustedFolderMissingError(stepOutcome.execError)) {
        setTrustedFolderPrompt({
          prompt: cycle.prompt,
          reason: stepOutcome.execError.message,
        })
        addAssistantMessage(`Trusted folder required: ${stepOutcome.execError.message}`)
        await actions.syncFromServer()
        return
      }

      const nextObservations = [...cycle.observations, stepOutcome.observation]
      const nextFingerprints = stepOutcome.fingerprint
        ? [...cycle.fingerprints, stepOutcome.fingerprint]
        : [...cycle.fingerprints]

      await actions.syncFromServer()
      const convId = cycle.conversationId || activeConversationId
      if (convId) {
        const conversation = await assistantApi.conversation(convId)
        setMessages(asUiMessages(conversation))
      }

      if (
        shouldFeedToolObservationBack(activeProposal.action)
        && !controller.signal.aborted
        && nextObservations.length <= MAX_TOOL_STEPS
      ) {
        setProcessingLabel(`Step ${stepNumber}/${MAX_TOOL_STEPS} · Reasoning on result…`)
        const resolvedLocation = await resolvePermittedLocation(settings, cycle.prompt)
        const followUp = await streamTurnWithProgress({
          message: cycle.prompt,
          conversationId: convId,
          requestSelection: {
            ...selectedModel,
            spokenMode: Boolean(cycle.speakReply),
            location: resolvedLocation,
            toolObservations: nextObservations,
            executedActionFingerprints: nextFingerprints,
          },
          controller,
        })
        if (!followUp.aborted) {
          await processProposalAndLoop({
            initialResult: followUp.result,
            originalPrompt: cycle.prompt,
            activeSettings: settings,
            speakReply: Boolean(cycle.speakReply),
            controller,
            initialObservations: nextObservations,
            initialFingerprints: nextFingerprints,
          })
        }
      } else if (stepOutcome.execError) {
        addAssistantMessage(`Action approved, but Windows could not complete it: ${stepOutcome.execError.message}`)
      } else if (stepOutcome.outcome) {
        addAssistantMessage(formatDesktopOutcomeReply(
          stepOutcome.outcome,
          stepOutcome.confirmed?.desktopAction?.type || activeProposal.action,
        ))
      }
      await loadHistory()
    } catch (error) {
      if (error?.aborted || error?.code === 'REQUEST_CANCELLED' || controller.signal.aborted) {
        if (pauseRequestedRef.current && pendingAgentCycleRef.current) {
          setPausedAgentCycle({
            ...pendingAgentCycleRef.current,
            pausedAt: new Date().toISOString(),
          })
        } else {
          addAssistantMessage('Generation stopped.')
        }
      } else {
        addAssistantMessage(error.message)
      }
    } finally {
      if (activeRequestRef.current === controller) activeRequestRef.current = null
      activeDesktopRunIdRef.current = null
      setBusy(false)
      setProcessingLabel('')
    }
  }

  const handlePickTrustedFolderInline = async () => {
    if (trustedFolderBusy || busy) return
    setTrustedFolderBusy(true)
    try {
      const folder = await pickTrustedFolder()
      if (!folder) return
      const existing = Array.isArray(settings?.trustedFolders) ? settings.trustedFolders : []
      const nextFolders = existing.includes(folder) ? existing : [...existing, folder]
      await preferenceApi.update({ trustedFolders: nextFolders }).catch(() => {})
      actions.updateSettings({ trustedFolders: nextFolders })
      const resumePrompt = trustedFolderPrompt?.prompt || ''
      setTrustedFolderPrompt(null)
      addAssistantMessage(`Trusted folder added: \`${folder}\`.`)
      if (resumePrompt) {
        await run(resumePrompt, {
          settingsOverride: {
            ...settings,
            trustedFolders: nextFolders,
          },
        })
      }
    } catch (err) {
      addAssistantMessage(err?.message || 'Could not pick a trusted folder.')
    } finally {
      setTrustedFolderBusy(false)
    }
  }

  const confirmWithStandingPermission = async () => {
    actions.updateSettings({ allowAppWebsiteLaunch: true, autoRunSafeActions: true })
    await confirm()
  }

  const handleResumePausedAgent = async () => {
    const paused = pausedAgentCycle
    if (!paused || busy) return
    setPausedAgentCycle(null)
    pauseRequestedRef.current = false
    const controller = new AbortController()
    activeRequestRef.current?.abort()
    activeRequestRef.current = controller
    setBusy(true)
    setProcessingLabel(`Resuming from step ${paused.observations.length}/${MAX_TOOL_STEPS}…`)
    try {
      const resolvedLocation = await resolvePermittedLocation(settings, paused.prompt)
      const followUp = await streamTurnWithProgress({
        message: paused.prompt,
        conversationId: paused.conversationId,
        requestSelection: {
          ...selectedModel,
          spokenMode: Boolean(paused.speakReply),
          location: resolvedLocation,
          toolObservations: paused.observations,
          executedActionFingerprints: paused.fingerprints,
        },
        controller,
      })
      if (!followUp.aborted) {
        await processProposalAndLoop({
          initialResult: followUp.result,
          originalPrompt: paused.prompt,
          activeSettings: settings,
          speakReply: Boolean(paused.speakReply),
          controller,
          initialObservations: paused.observations,
          initialFingerprints: paused.fingerprints,
        })
      }
      await loadHistory()
    } catch (err) {
      if (!(err?.aborted || controller.signal.aborted)) {
        addAssistantMessage(err?.message || 'Could not resume workflow.')
      }
    } finally {
      if (activeRequestRef.current === controller) activeRequestRef.current = null
      activeDesktopRunIdRef.current = null
      setBusy(false)
      setProcessingLabel('')
    }
  }

  const cancel = async () => {
    if (!proposal?.remote || busy) return
    pendingAgentCycleRef.current = null
    setBusy(true)
    try {
      await assistantApi.cancel(proposal.actionId)
      setProposal(null)
      if (activeConversationId) {
        const conversation = await assistantApi.conversation(activeConversationId)
        setMessages(asUiMessages(conversation))
      }
      await loadHistory()
    } catch (error) {
      addAssistantMessage(error.message)
    } finally {
      setBusy(false)
    }
  }

  const handleExportCurrentChat = async () => {
    try {
      if (activeConversationId && syncState.status === 'online') {
        const exported = await assistantApi.exportConversation(activeConversationId, 'markdown')
        downloadExportArtifact(exported)
        return
      }
      const markdown = formatConversationMarkdown({
        title: 'MAX Conversation',
        messages: messages.map((m) => ({ role: m.role?.toUpperCase?.() || 'ASSISTANT', content: m.text, createdAt: m.createdAt })),
      })
      downloadExportArtifact({ filename: 'max-conversation.md', mimeType: 'text/markdown', content: markdown })
    } catch (error) {
      addAssistantMessage(error?.message || 'Unable to export this conversation.')
    }
  }

  const handleClearCurrentChat = async () => {
    if (activeConversationId && typeof onClearCurrentConversation === 'function') {
      const cleared = await onClearCurrentConversation(activeConversationId)
      if (cleared) startNewConversation()
      return
    }
    setPendingClearLocalChat(true)
  }

  const handleSaveMessagePdf = async (message) => {
    try {
      const generated = await artifactApi.generate({
        kind: 'report',
        format: 'pdf',
        title: 'MAX Response',
        prompt: String(message?.text || '').slice(0, 12_000),
      })
      const saved = await saveGeneratedArtifact({
        filename: generated.filename,
        base64: generated.base64,
        mimeType: generated.mimeType,
        trustedFolders: settings?.trustedFolders || [],
      })
      if (saved?.saved) {
        addAssistantMessage(`Saved verified PDF at: \`${saved.path}\``)
      }
    } catch (error) {
      addAssistantMessage(`Unable to save PDF: ${error?.message || 'Unknown error'}`)
    }
  }

  const toggleDocument = (documentId) => {
    setSelectedDocumentIds((current) => {
      if (current.includes(documentId)) return current.filter((id) => id !== documentId)
      if (current.length >= 10) {
        setAttachmentError('Select up to 10 library files at a time.')
        return current
      }
      setAttachmentError('')
      return [...current, documentId]
    })
  }

  const removeDocument = (event, document) => {
    event.stopPropagation()
    setPendingDocumentDelete(document)
  }

  const confirmDeleteDocument = async () => {
    const document = pendingDocumentDelete
    setPendingDocumentDelete(null)
    if (!document) return
    try {
      await assistantApi.removeDocument(document.id)
      setDocuments((current) => current.filter((item) => item.id !== document.id))
      setSelectedDocumentIds((current) => current.filter((id) => id !== document.id))
    } catch (error) {
      setAttachmentError(error.message)
    }
  }

  const hasConversationMessages = messages.length > 0 || Boolean(proposal)

  return (
    <>
      <main className="mymate-chat-shell">
        {providerStatus?.fallbackActive && (
          <div
            role="status"
            style={{
              margin: '8px 20px 0',
              padding: '7px 12px',
              borderRadius: 8,
              border: '1px solid var(--border)',
              background: 'var(--surface-alt)',
              color: 'var(--muted)',
              fontSize: '0.8rem',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 10,
            }}
          >
            <span>
              Using <strong style={{ color: 'var(--text)' }}>{providerName(providerStatus.provider)} · {modelName(providerStatus.model)}</strong> (fallback active): {providerStatus.message}
            </span>
          </div>
        )}
        {libraryOpen && (
          <aside
            id="assistant-document-library"
            className="content-card"
            style={{ margin: '10px 20px 0', maxHeight: 240, overflowY: 'auto' }}
            aria-label="Chat with your files"
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
              <div>
                <strong>Files &amp; Knowledge Context</strong>
                <small style={{ marginLeft: 8 }}>Select files to ground this chat</small>
              </div>
              <button
                type="button"
                className="button secondary"
                style={{ minHeight: 30, padding: '4px 10px' }}
                disabled={attachmentLoading || syncState.status !== 'online'}
                onClick={() => attachmentInputRef.current?.click()}
              >
                {attachmentLoading ? 'Adding…' : '+ Add files'}
              </button>
            </div>
            {libraryLoading && <p className="muted">Loading your files…</p>}
            {!libraryLoading && !documents.length && (
              <p className="muted">Upload PDF, DOCX, PPTX, XLSX, CSV, TXT, or code files to ground answers with citations.</p>
            )}
            {!libraryLoading && documents.length > 0 && (
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(230px, 1fr))', gap: 8 }}>
                {documents.map((document) => (
                  <div
                    key={document.id}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: 8,
                      padding: '6px 10px',
                      border: '1px solid var(--border)',
                      borderRadius: 8,
                    }}
                  >
                    <label style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0, cursor: 'pointer' }}>
                      <input
                        type="checkbox"
                        checked={selectedDocumentIds.includes(document.id)}
                        onChange={() => toggleDocument(document.id)}
                        style={{ width: 'auto' }}
                      />
                      <span style={{ fontSize: '0.82rem', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                        {document.name}
                      </span>
                    </label>
                    <button
                      type="button"
                      className="icon-button"
                      aria-label={`Delete ${document.name} from library`}
                      onClick={(event) => removeDocument(event, document)}
                    >
                      ×
                    </button>
                  </div>
                ))}
              </div>
            )}
          </aside>
        )}

        {providerStatus?.issue && syncState.status === 'online' && (
          <div className="mymate-status-banner" role="status">
            <span>
              <strong>{statusTitle(providerStatus.issue)}</strong> — {providerStatus.message}
            </span>
          </div>
        )}

        {(hasConversationMessages || activeConversationId || (settings?.wakeWordEnabled && isLocalWakeWordSupported())) && (
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, padding: '8px 20px 0', flexWrap: 'wrap' }}>
            <div>
              {settings?.wakeWordEnabled && isLocalWakeWordSupported() && (
                <span className="mymate-tag" role="status" title={wakeWordError || 'Local SpeechRecognition wake listener active'}>
                  {wakeWordState === 'listening' ? 'Listening for “Hey Max”' : `Wake word: ${wakeWordState}`}
                  <button
                    type="button"
                    style={{ marginLeft: 6, background: 'none', border: 'none', color: 'inherit', cursor: 'pointer', padding: 0, textDecoration: 'underline' }}
                    onClick={() => actions.updateSettings({ wakeWordEnabled: false })}
                  >
                    Turn off
                  </button>
                </span>
              )}
            </div>
            {(hasConversationMessages || activeConversationId) && (
              <div style={{ display: 'flex', gap: 8 }}>
                {activeConversationId && (
                  <button
                    type="button"
                    className="mymate-msg-action-btn"
                    onClick={() => setShareTarget({
                      resourceType: 'CONVERSATION',
                      resourceId: activeConversationId,
                      title: 'Shared MAX Conversation',
                    })}
                    title="Share this conversation"
                    aria-label="Share this conversation"
                  >
                    <Share2 size={13} />
                    <span>Share</span>
                  </button>
                )}
                <button
                  type="button"
                  className="mymate-msg-action-btn"
                  onClick={handleExportCurrentChat}
                  title="Export this conversation"
                  aria-label="Export this conversation"
                >
                  <Download size={13} />
                  <span>Export</span>
                </button>
                <button
                  type="button"
                  className="mymate-msg-action-btn"
                  onClick={handleClearCurrentChat}
                  title="Clear current conversation"
                  aria-label="Clear current conversation"
                >
                  <Trash2 size={13} />
                  <span>Clear chat</span>
                </button>
              </div>
            )}
          </div>
        )}

        <div ref={chatHistoryRef} className="mymate-chat-stream" aria-live="polite">
          <div className="mymate-chat-stream-inner">
            {!hasConversationMessages ? (
              <section className="mymate-welcome">
                <div className="mymate-welcome-logo">
                  <MaxLogo variant="full" size="welcome" alt="MAX" />
                </div>
                <h1 className="sr-only">MAX</h1>
                <p>{"Hey! I'm Max. What can I do for you?"}</p>
                <small className="muted" style={{ marginTop: 4 }}>Your Personal AI. Your Computer. Your World.</small>
              </section>
            ) : (
              messages.map((message) => (
                <AssistantMessageRow
                  key={message.id}
                  message={message}
                  trustedFolders={settings?.trustedFolders || []}
                  isSpeakingThis={voiceAssistant.speakingId === message.id}
                  onToggleSpeak={voiceAssistant.speak}
                  onSaveArtifactSuccess={(savedPath) => addAssistantMessage(`Verified & saved deliverable on disk at \`${savedPath}\`.`)}
                  onSaveArtifactError={(errMsg) => addAssistantMessage(`Could not save file: ${errMsg}`)}
                  onShareArtifact={(msg) => setShareTarget({
                    resourceType: 'DOCUMENT',
                    title: msg.artifact.title || msg.artifact.filename,
                    content: msg.artifact.previewText || msg.text || '',
                    metadata: {
                      filename: msg.artifact.filename,
                      format: msg.artifact.format,
                      sizeBytes: msg.artifact.sizeBytes,
                    },
                  })}
                  onShareMessage={(msg) => setShareTarget({
                    resourceType: 'MESSAGE',
                    title: 'MAX Response',
                    content: msg.text,
                  })}
                  onSavePdf={handleSaveMessagePdf}
                  onSaveImage={async (imageItem) => {
                    try {
                      const src = resolveAssistantMediaUrl(imageItem.url || imageItem.preview || imageItem.dataUrl || '')
                      if (!src) throw new Error('Image data URL unavailable.')
                      const response = await fetch(src)
                      if (!response.ok) throw new Error(`Download failed (${response.status})`)
                      const blob = await response.blob()
                      const dataUrl = await new Promise((resolve, reject) => {
                        const reader = new FileReader()
                        reader.onload = () => resolve(String(reader.result || ''))
                        reader.onerror = () => reject(new Error('Could not read image bytes'))
                        reader.readAsDataURL(blob)
                      })
                      const base64 = dataUrl.includes(',') ? dataUrl.split(',')[1] : ''
                      if (!base64) throw new Error('Image encoding empty')
                      const saved = await saveGeneratedArtifact({
                        filename: imageItem.name || `max-image-${Date.now()}.png`,
                        base64,
                        mimeType: imageItem.mimeType || blob.type || 'image/png',
                        trustedFolders: settings?.trustedFolders || [],
                      })
                      if (saved?.saved) {
                        addAssistantMessage(`Saved image on disk at \`${saved.path}\`.`)
                      }
                    } catch (err) {
                      addAssistantMessage(`Could not save image: ${err?.message || 'Save failed'}`)
                    }
                  }}
                />
              ))
            )}

            {busy && !messages.some((m) => m.streaming) && (
              <div className="mymate-msg-row assistant">
                <span className="mymate-msg-avatar" aria-hidden="true">
                  <MaxLogo variant="icon" size="avatar" decorative />
                </span>
                <div className="mymate-msg-bubble muted" style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                  <span>{processingLabel || 'Thinking…'}</span>
                  {pendingAgentCycleRef.current && (
                    <button
                      type="button"
                      className="button ghost compact"
                      onClick={pauseAgentWorkflow}
                      title="Pause workflow for manual review or takeover"
                    >
                      Pause
                    </button>
                  )}
                </div>
              </div>
            )}

            {pausedAgentCycle && !busy && (
              <article className="mymate-proposal-card">
                <div className="mymate-proposal-head">
                  <strong>Workflow Paused</strong>
                  <span className="mymate-risk-badge low">STEP {pausedAgentCycle.observations.length}/{MAX_TOOL_STEPS}</span>
                </div>
                <div>Paused safely after {pausedAgentCycle.observations.length} completed step{pausedAgentCycle.observations.length === 1 ? '' : 's'}. Resume automatically or type your own instructions below to take over manually.</div>
                <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end', flexWrap: 'wrap' }}>
                  <button className="button ghost" type="button" onClick={() => { setPausedAgentCycle(null); pendingAgentCycleRef.current = null }}>
                    Dismiss
                  </button>
                  <button className="button primary" type="button" onClick={handleResumePausedAgent}>
                    Resume Workflow
                  </button>
                </div>
              </article>
            )}

            {trustedFolderPrompt && (
              <article className="mymate-proposal-card">
                <div className="mymate-proposal-head">
                  <strong>Workspace Folder Access</strong>
                  <span className="mymate-risk-badge low">TRUSTED FOLDER</span>
                </div>
                <div>{trustedFolderPrompt.reason}</div>
                <small>MAX can only read, list, search, or run safe checks inside folders you explicitly trust.</small>
                <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end', flexWrap: 'wrap' }}>
                  <button className="button ghost" disabled={busy || trustedFolderBusy} type="button" onClick={() => setTrustedFolderPrompt(null)}>
                    Dismiss
                  </button>
                  <button className="button primary" disabled={busy || trustedFolderBusy} type="button" onClick={handlePickTrustedFolderInline}>
                    <FolderOpen size={14} />
                    <span>{trustedFolderBusy ? 'Saving…' : 'Choose Trusted Folder'}</span>
                  </button>
                </div>
              </article>
            )}

            {proposal && (
              <article className="mymate-proposal-card">
                <div className="mymate-proposal-head">
                  <strong>Confirmation Required</strong>
                  <span className={`mymate-risk-badge ${(proposal.riskLevel || 'MEDIUM').toLowerCase()}`}>
                    {proposal.riskLevel || 'MEDIUM'} RISK
                  </span>
                </div>
                <div>{proposal.response}</div>
                <ProposalDetails data={proposal.data} />
                <small>Nothing has changed yet. Review and approve to execute this action.</small>
                <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end', flexWrap: 'wrap' }}>
                  <button className="button ghost" disabled={busy} type="button" onClick={cancel}>
                    Cancel
                  </button>
                  {proposal.permissionCategory === 'app_website_launch' && (
                    <button
                      className="button secondary"
                      disabled={busy}
                      type="button"
                      onClick={confirmWithStandingPermission}
                    >
                      Always allow apps &amp; websites
                    </button>
                  )}
                  <button className="button primary" disabled={busy} type="button" onClick={confirm}>
                    {busy ? 'Executing…' : 'Approve & Execute'}
                  </button>
                </div>
              </article>
            )}
          </div>
        </div>

        <div className="mymate-composer-area">
          {voiceStatusVisible && (
            <VoiceRecordingOverlay
              state={voiceAssistant.state}
              lifecycle={voiceAssistant.lifecycle}
              vadStatus={voiceAssistant.vadStatus}
              error={voiceAssistant.error}
              elapsedSeconds={voiceAssistant.elapsedSeconds}
              audioLevel={voiceAssistant.audioLevel}
              microphoneLabel={voiceAssistant.microphoneLabel}
              transcriptPreview={voiceAssistant.interimTranscript}
              continuousMode={walkAndTalkEnabled}
              permissionBlocked={voiceAssistant.permissionBlocked}
              onStop={voiceAssistant.stopRecording}
              onCancel={dismissVoiceOverlay}
              onRetry={voiceAssistant.startRecording}
              onOpenSettings={openDesktopMicrophoneSettings}
              onSubmit={() => {
                run(input, { speakReply: true })
                voiceAssistant.clearStatus()
              }}
              onContinue={dismissVoiceOverlay}
            />
          )}

          <form
            className={`mymate-composer-box ${composerDragging ? 'dragging' : ''}`}
            aria-busy={busy}
            onSubmit={(event) => {
              event.preventDefault()
              run(input, { speakReply: inputOrigin === 'voice' })
              setInputOrigin('typed')
            }}
            onDragEnter={(event) => { event.preventDefault(); setComposerDragging(true) }}
            onDragOver={(event) => { event.preventDefault(); setComposerDragging(true) }}
            onDragLeave={(event) => {
              if (!event.currentTarget.contains(event.relatedTarget)) setComposerDragging(false)
            }}
            onDrop={(event) => {
              event.preventDefault()
              setComposerDragging(false)
              handleFiles(event.dataTransfer.files)
            }}
            onPaste={(event) => {
              const files = assistantClipboardFiles(event.clipboardData)
              if (!files.length) return
              event.preventDefault()
              handleFiles(files)
            }}
          >
            <input
              ref={attachmentInputRef}
              className="sr-only"
              type="file"
              multiple
              tabIndex={-1}
              accept={ASSISTANT_FILE_ACCEPT}
              onChange={(event) => {
                handleFiles(event.target.files)
                event.target.value = ''
              }}
            />

            {(pendingAttachments.length > 0 || selectedDocuments.length > 0 || attachments.length > 0) && (
              <div className="assistant-attachment-tray" aria-label="Attachment processing and files ready to send">
                {pendingAttachments.map((attachment) => (
                  <span className="mymate-tag" style={{ padding: '6px 10px' }} key={attachment.id} aria-busy="true">
                    <ProgressBar
                      value={attachment.progress}
                      label={attachment.name}
                      pendingLabel={attachment.status || 'Processing file…'}
                      completeLabel="Ready"
                    />
                  </span>
                ))}
                {selectedDocuments.map((document) => (
                  <span className="mymate-tag" key={document.id}>
                    <b>{document.name}</b>
                    <button
                      type="button"
                      style={{ border: 0, background: 'transparent', padding: 0, marginLeft: 4 }}
                      aria-label={`Stop using ${document.name}`}
                      onClick={() => setSelectedDocumentIds((current) => current.filter((id) => id !== document.id))}
                    >
                      ×
                    </button>
                  </span>
                ))}
                {attachments.map((attachment, index) => (
                  attachment.kind === 'image' && attachment.dataUrl ? (
                    <div className="assistant-composer-thumb-card" key={`${attachment.name}-${index}`}>
                      <img src={attachment.dataUrl} alt={attachment.name} />
                      <div className="assistant-composer-thumb-meta">
                        <b title={attachment.name}>{attachment.name}</b>
                        <small>{formatAttachmentSize(attachment.size)}</small>
                      </div>
                      <button
                        type="button"
                        className="assistant-composer-thumb-remove"
                        aria-label={`Remove ${attachment.name}`}
                        title={`Remove ${attachment.name}`}
                        onClick={() => setAttachments((current) => current.filter((_, itemIndex) => itemIndex !== index))}
                      >
                        ×
                      </button>
                    </div>
                  ) : (
                    <span className="mymate-tag" key={`${attachment.name}-${index}`}>
                      <b>{attachment.name}</b> ({formatAttachmentSize(attachment.size)})
                      <button
                        type="button"
                        style={{ border: 0, background: 'transparent', padding: 0, marginLeft: 4 }}
                        aria-label={`Remove ${attachment.name}`}
                        onClick={() => setAttachments((current) => current.filter((_, itemIndex) => itemIndex !== index))}
                      >
                        ×
                      </button>
                    </span>
                  )
                ))}
              </div>
            )}

            <label className="sr-only" htmlFor="assistant-input">Message MAX</label>
            <textarea
              ref={inputRef}
              id="assistant-input"
              rows={2}
              value={input}
              maxLength={MAX_ASSISTANT_MESSAGE_LENGTH}
              spellCheck
              onChange={(event) => setInput(event.target.value)}
              onKeyDown={(event) => {
                if (event.nativeEvent.isComposing || event.keyCode === 229) return
                if (event.key === 'Enter' && !event.shiftKey && !voiceBusy && !busy && !attachmentLoading) {
                  event.preventDefault()
                  run(input, { speakReply: inputOrigin === 'voice' })
                  setInputOrigin('typed')
                }
              }}
              placeholder={
                attachments.length || selectedDocuments.length
                  ? 'Ask MAX what to do with these files…'
                  : 'Message MAX…'
              }
            />

            <div className="mymate-composer-toolbar">
              <div className="mymate-composer-tools-left">
                <button
                  className="mymate-tool-pill"
                  type="button"
                  disabled={busy || attachmentLoading}
                  aria-label="Attach file"
                  title="Attach PDF, DOCX, PPTX, XLSX, CSV, TXT, code, or image"
                  onClick={() => attachmentInputRef.current?.click()}
                >
                  <Paperclip size={13} />
                  <span>{attachmentLoading ? 'Adding…' : 'Attach'}</span>
                </button>

                <select
                  className="mymate-composer-select"
                  aria-label="AI provider and model"
                  value={modelSelection}
                  disabled={busy}
                  onChange={(event) => setModelSelection(event.target.value)}
                >
                  {modelGroups.map((group) => (
                    <optgroup key={group.id} label={group.label}>
                      {group.options.map((option) => (
                        <option key={option.value} value={option.value} disabled={option.disabled}>
                          {option.label}
                        </option>
                      ))}
                    </optgroup>
                  ))}
                </select>

                <button
                  className="mymate-tool-pill icon-only"
                  type="button"
                  disabled={busy || refreshingModels || syncState.status !== 'online'}
                  aria-label="Refresh AI models"
                  title="Refresh available AI models"
                  onClick={refreshModelsCatalog}
                >
                  <RefreshCw size={12} className={refreshingModels ? 'spin' : ''} />
                </button>

                <select
                  className="mymate-composer-select"
                  aria-label="Active project context"
                  value={selectedProjectId}
                  disabled={busy}
                  onChange={(event) => {
                    const nextId = event.target.value
                    setSelectedProjectId(nextId)
                    onProjectChange?.(nextId)
                  }}
                >
                  <option value="">General Workspace</option>
                  {(projects || []).filter((p) => p.status !== 'ARCHIVED').map((project) => (
                    <option key={project.id} value={project.id}>
                      {project.name}
                    </option>
                  ))}
                </select>

                <button
                  className={`mymate-tool-pill ${libraryOpen ? 'active' : ''}`}
                  type="button"
                  aria-expanded={libraryOpen}
                  aria-controls="assistant-document-library"
                  onClick={() => setLibraryOpen((current) => !current)}
                  title="Select saved files for context"
                >
                  <FolderOpen size={13} />
                  <span>Files{selectedDocumentIds.length > 0 ? ` (${selectedDocumentIds.length})` : ''}</span>
                </button>

                <button
                  className={`mymate-tool-pill ${walkAndTalkEnabled ? 'active' : ''}`}
                  type="button"
                  disabled={busy || attachmentLoading || syncState.status !== 'online' || (!walkAndTalkEnabled && voiceBusy)}
                  aria-label={walkAndTalkEnabled ? 'Stop walk and talk mode' : 'Start walk and talk mode'}
                  aria-pressed={walkAndTalkEnabled}
                  onClick={toggleWalkAndTalk}
                  title="Hands-free voice conversation"
                >
                  <Radio size={13} />
                  <span>{walkAndTalkEnabled ? 'End Walk' : 'Walk'}</span>
                </button>
              </div>

              <div className="mymate-composer-tools-right">
                {input.length >= MAX_ASSISTANT_MESSAGE_LENGTH * 0.85 && (
                  <small aria-live="polite">
                    {input.length.toLocaleString()}/{MAX_ASSISTANT_MESSAGE_LENGTH.toLocaleString()}
                  </small>
                )}

                <button
                  className={`mymate-tool-pill icon-only ${voiceAssistant.state === 'recording' ? 'active' : ''}`}
                  type="button"
                  disabled={busy || attachmentLoading || ['requesting', 'transcribing'].includes(voiceAssistant.state)}
                  aria-label={voiceAssistant.state === 'recording' ? 'Stop voice recording' : 'Start voice recording'}
                  aria-pressed={voiceAssistant.state === 'recording'}
                  onClick={() => {
                    if (voiceAssistant.state === 'recording') {
                      voiceAssistant.stopRecording()
                    } else {
                      voiceAssistant.stopSpeaking()
                      voiceAssistant.startRecording()
                    }
                  }}
                  title={voiceAssistant.state === 'recording' ? 'Stop recording' : 'Voice input'}
                >
                  {voiceAssistant.state === 'recording' ? <Square size={13} /> : <Mic size={14} />}
                </button>

                {busy ? (
                  <button
                    type="button"
                    className="mymate-send-btn stop"
                    onClick={stopGeneration}
                    aria-label="Stop response"
                    title="Stop response"
                  >
                    <Square size={13} />
                  </button>
                ) : (
                  <button
                    type="submit"
                    className="mymate-send-btn"
                    disabled={attachmentLoading || voiceBusy || (!input.trim() && !attachments.length && !selectedDocuments.length)}
                    aria-label="Send message"
                    title="Send message"
                  >
                    <ArrowUp size={15} />
                  </button>
                )}
              </div>
            </div>
          </form>

          {attachmentError && <p className="danger-text" style={{ textAlign: 'center', fontSize: '0.82rem', marginTop: 6 }} role="alert">{attachmentError}</p>}
          <p className="mymate-footnote">MAX can make mistakes. Always review high-risk actions before approving.</p>
        </div>
      </main>

      {planBlocks && (
        <DailyPlanDialog
          blocks={planBlocks}
          onSave={async (date, blocks) => {
            try {
              const updatable = (blocks || []).filter((block) => block.type === 'task' || block.type === 'reminder')
              for (const block of updatable) {
                if (block.type === 'task') {
                  if (block.sourceId) {
                    const existing = (data.tasks || []).find((task) => task.id === block.sourceId)
                    if (existing) {
                      await actions.updateTask(existing.id, { ...existing, title: block.title, dueDate: date, dueTime: block.start })
                    }
                  } else if (block.title?.trim()) {
                    await actions.addTask({ title: block.title.trim(), dueDate: date, dueTime: block.start, priority: block.priority || 'Medium' })
                  }
                } else if (block.type === 'reminder' && block.sourceId) {
                  const existing = (data.reminders || []).find((item) => item.id === block.sourceId)
                  if (existing && new Date(`${date}T${block.start}:00`).getTime() > Date.now()) {
                    await actions.updateReminder(existing.id, { ...existing, title: block.title, date, time: block.start })
                  }
                }
              }
              addAssistantMessage('Your daily plan has been saved to your schedule.')
            } catch (error) {
              addAssistantMessage(`Could not save your daily plan: ${error.message}`)
            }
          }}
          onClose={() => setPlanBlocks(null)}
        />
      )}
      <ConfirmDialog
        open={Boolean(pendingDocumentDelete)}
        title="Delete file from library?"
        message={`Permanently delete "${pendingDocumentDelete?.name || 'this file'}" from your uploaded library?`}
        confirmLabel="Delete file"
        onConfirm={confirmDeleteDocument}
        onCancel={() => setPendingDocumentDelete(null)}
      />
      <ConfirmDialog
        open={pendingClearLocalChat}
        title="Clear current chat?"
        message="This resets the messages visible in this conversation window without affecting your saved files or projects."
        confirmLabel="Clear chat"
        onConfirm={() => { setPendingClearLocalChat(false); startNewConversation() }}
        onCancel={() => setPendingClearLocalChat(false)}
      />
      <ShareDialog
        open={Boolean(shareTarget)}
        target={shareTarget}
        onClose={() => setShareTarget(null)}
      />
    </>
  )
}
