import { useCallback, useEffect, useRef, useState } from 'react'
import ConfirmDialog from '../components/common/ConfirmDialog.jsx'
import MaxLogo from '../components/common/MaxLogo.jsx'
import PageHeader from '../components/common/PageHeader.jsx'
import Toast from '../components/common/Toast.jsx'
import PersonalContextPanel from '../components/settings/PersonalContextPanel.jsx'
import ShareManagerPanel from '../components/share/ShareManagerPanel.jsx'
import { useAppData } from '../context/AppDataContext.jsx'
import { useAuth } from '../context/AuthContext.jsx'
import { useVoiceAssistant } from '../hooks/useVoiceAssistant.js'
import { useVoiceCapabilities } from '../hooks/useVoiceCapabilities.js'
import { assistantApi } from '../services/assistantApi.js'
import { connectorApi } from '../services/connectorApi.js'
import {
  getBackgroundAssistantStatus,
  getDesktopVersion,
  pickTrustedFolder,
  setDesktopPetCharacter,
  setDesktopPetVisibility,
  testDesktopNotification,
  updateBackgroundAssistantConfig,
} from '../services/desktopService.js'
import { downloadBackup, validateBackup } from '../services/storageService.js'
import { PET_CHOICES } from '../utils/petPreferences.js'
import { SEASON_CATALOG, SEASON_REGIONS, detectSeason } from '../utils/seasonalAtmosphere.js'
import { ASSISTANT_VOICES, assistantVoiceProfile } from '../utils/voicePreferences.js'

const ALLOWLIST_APPS = [
  { id: 'vscode', label: 'VS Code' },
  { id: 'browser', label: 'Web Browser' },
  { id: 'file_explorer', label: 'File Explorer' },
  { id: 'notepad', label: 'Notepad' },
  { id: 'calculator', label: 'Calculator' },
  { id: 'outlook', label: 'Outlook' },
  { id: 'word', label: 'Microsoft Word' },
  { id: 'excel', label: 'Microsoft Excel' },
  { id: 'powerpoint', label: 'Microsoft PowerPoint' },
  { id: 'whatsapp', label: 'WhatsApp' },
]

export default function SettingsPage({ onNavigate, providerStatus = null, onProviderStatusChange = null }) {
  const data = useAppData()
  const { settings, actions, syncState } = data
  const { user, logout } = useAuth()
  const [form, setForm] = useState(settings)
  const [version, setVersion] = useState('…')
  const [confirmReset, setConfirmReset] = useState(false)
  const [pendingImport, setPendingImport] = useState(null)
  const [microphoneLoading, setMicrophoneLoading] = useState(false)
  const [microphones, setMicrophones] = useState([])
  const [providersInfo, setProvidersInfo] = useState(() => providerStatus?.providers || [])
  const [refreshingProviders, setRefreshingProviders] = useState(false)
  const [systemDiag, setSystemDiag] = useState(null)
  const [diagLoading, setDiagLoading] = useState(false)
  const [connectors, setConnectors] = useState([])
  const [bgMeta, setBgMeta] = useState({ supported: false, shortcutRegistered: true, allowedShortcuts: ['Alt+Space', 'CommandOrControl+Shift+Space', 'CommandOrControl+Alt+M', 'CommandOrControl+Shift+M'] })
  const [toast, setToast] = useState({ message: '', tone: 'success' })
  const fileRef = useRef(null)
  const ignoreVoicePreviewTranscript = useCallback(() => {}, [])
  const voicePreview = useVoiceAssistant({
    online: syncState.status === 'online',
    voice: form.assistantVoice,
    voiceRepliesEnabled: true,
    voiceSpeed: form.voiceSpeed ?? 1,
    outputVolume: .86,
    onTranscript: ignoreVoicePreviewTranscript,
  })
  const voiceCapabilities = useVoiceCapabilities(syncState.status === 'online', providerStatus)
  const voicePreviewBusy = ['preparing', 'playing'].includes(voicePreview.speechState)
  const loadConnectors = useCallback(async () => {
    try {
      const res = await connectorApi.status()
      setConnectors(Array.isArray(res) ? res : (res?.providers || []))
    } catch {
      setConnectors([])
    }
  }, [])
  useEffect(() => {
    if (providerStatus?.providers) {
      setProvidersInfo(providerStatus.providers)
    }
  }, [providerStatus])
  useEffect(() => {
    getDesktopVersion().then(setVersion)
    getBackgroundAssistantStatus().then((status) => {
      setBgMeta({
        supported: Boolean(status?.supported),
        shortcutRegistered: status?.shortcutRegistered !== false,
        allowedShortcuts: status?.allowedShortcuts || ['Alt+Space', 'CommandOrControl+Shift+Space', 'CommandOrControl+Alt+M', 'CommandOrControl+Shift+M'],
      })
    }).catch(() => {})
    if (!providerStatus && syncState.status === 'online') {
      assistantApi.status().then((res) => setProvidersInfo(res?.providers || [])).catch(() => {})
    }
    loadConnectors()
  }, [loadConnectors, providerStatus, syncState.status])
  useEffect(() => setForm(settings), [settings])
  useEffect(() => {
    if (voicePreview.speechError) {
      setToast({ message: voicePreview.speechError, tone: 'error' })
    } else if (voicePreview.speechState === 'playing') {
      setToast({ message: `${assistantVoiceProfile(form.assistantVoice).name} voice preview is playing.`, tone: 'success' })
    }
  }, [form.assistantVoice, voicePreview.speechError, voicePreview.speechState])
  const update = (key, value) => setForm((current) => ({ ...current, [key]: value }))
  const storeMicrophones = (devices) => {
    const inputs = devices
      .filter((device) => device.kind === 'audioinput' && device.deviceId)
      .filter((device, index, all) => all.findIndex((candidate) => candidate.deviceId === device.deviceId) === index)
    setMicrophones(inputs)
    return inputs
  }
  useEffect(() => {
    globalThis.navigator?.mediaDevices?.enumerateDevices?.()
      .then(storeMicrophones)
      .catch(() => {})
  }, [])
  const detectMicrophones = async () => {
    if (!globalThis.navigator?.mediaDevices?.getUserMedia) {
      setToast({ message: 'Microphone selection is not supported on this device.', tone: 'error' })
      return
    }
    setMicrophoneLoading(true)
    let stream
    try {
      stream = await globalThis.navigator.mediaDevices.getUserMedia({ audio: true, video: false })
      const inputs = storeMicrophones(await globalThis.navigator.mediaDevices.enumerateDevices())
      if (form.microphoneDeviceId && !inputs.some((device) => device.deviceId === form.microphoneDeviceId)) {
        update('microphoneDeviceId', '')
      }
      setToast({
        message: inputs.length
          ? `Found ${inputs.length} microphone${inputs.length === 1 ? '' : 's'}. Choose the one you speak into, then save.`
          : 'No microphone input was found.',
        tone: inputs.length ? 'success' : 'error',
      })
    } catch (microphoneError) {
      setToast({ message: microphoneError?.message || 'Microphone access was denied.', tone: 'error' })
    } finally {
      stream?.getTracks().forEach((track) => track.stop())
      setMicrophoneLoading(false)
    }
  }
  const selectAssistantVoice = (voice) => {
    voicePreview.stopSpeaking()
    update('assistantVoice', voice)
    actions.updateSettings({ assistantVoice: voice })
    setToast({ message: `${assistantVoiceProfile(voice).name} voice selected.`, tone: 'success' })
  }
  const previewAssistantVoice = () => {
    const profile = assistantVoiceProfile(form.assistantVoice)
    voicePreview.unlockAudioOutput()
    setToast({ message: `Preparing ${profile.name}'s natural voice preview…`, tone: 'success' })
    void voicePreview.speak(
      `Hi! I am ${profile.name}. I will speak naturally and help you with whatever you are working on.`,
      `settings-voice-preview-${profile.id}`,
    )
  }
  const selectThemeMode = (theme) => {
    update('theme', theme)
    update('themePreset', 'neural-dark')
    actions.updateSettings({ theme, themePreset: 'neural-dark' })
    setToast({ message: `${theme === 'dark' ? 'Dark' : 'Light'} appearance applied.`, tone: 'success' })
  }
  const handleAddFolder = async () => {
    const folder = await pickTrustedFolder()
    if (!folder) return
    const current = Array.isArray(form.trustedFolders) ? form.trustedFolders : []
    if (!current.includes(folder)) {
      const next = [...current, folder]
      update('trustedFolders', next)
      actions.updateSettings({ trustedFolders: next })
      setToast({ message: `Added trusted folder: ${folder}`, tone: 'success' })
    }
  }
  const handleRemoveFolder = (folder) => {
    const next = (form.trustedFolders || []).filter((f) => f !== folder)
    update('trustedFolders', next)
    actions.updateSettings({ trustedFolders: next })
  }
  const toggleAllowedApp = (appId) => {
    const current = Array.isArray(form.allowedApps) ? form.allowedApps : []
    const next = current.includes(appId) ? current.filter((a) => a !== appId) : [...current, appId]
    update('allowedApps', next)
  }
  const save = async (event) => {
    event.preventDefault()
    if (!form.userName.trim()) return setToast({ message: 'Your name cannot be empty.', tone: 'error' })
    if (form.availableStart >= form.availableEnd) return setToast({ message: 'Available end time must be later than the start time.', tone: 'error' })
    if (form.collegeMailAccount.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.collegeMailAccount.trim())) {
      return setToast({ message: 'Enter a valid email address.', tone: 'error' })
    }
    actions.updateSettings(form)
    setDesktopPetCharacter(form.petCharacter).catch(() => {})
    setDesktopPetVisibility(form.petVisible).catch(() => {})
    const bgRes = await updateBackgroundAssistantConfig({
      minimizeToTray: form.minimizeToTray !== false,
      launchOnStartup: form.launchOnStartup === true,
      globalShortcut: form.globalShortcut || 'Alt+Space',
      backgroundActivityEnabled: form.backgroundActivityEnabled !== false,
      quietHoursEnabled: Boolean(form.quietHoursEnabled),
      quietHoursStart: form.quietHoursStart || '22:00',
      quietHoursEnd: form.quietHoursEnd || '07:00',
    }).catch(() => null)
    if (bgRes) {
      setBgMeta((prev) => ({
        ...prev,
        shortcutRegistered: bgRes.shortcutRegistered !== false,
      }))
    }
    if (bgRes && bgRes.shortcutRegistered === false) {
      setToast({ message: 'Settings saved, but the chosen global shortcut is already reserved by another app.', tone: 'error' })
      return
    }
    setToast({ message: 'Settings saved.', tone: 'success' })
  }
  const readImport = async (event) => {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) return
    try {
      if (file.size > 5_000_000) throw new Error('Backup files must be smaller than 5 MB.')
      const result = validateBackup(JSON.parse(await file.text()))
      if (!result.valid) throw new Error(result.error)
      setPendingImport(result.data)
    } catch (error) {
      setToast({ message: error.message || 'Could not read this backup.', tone: 'error' })
    }
  }
  const runSystemDiagnostics = async () => {
    if (diagLoading) return
    setDiagLoading(true)
    try {
      const [serverDiag, bridgeCaps, visibleWindows] = await Promise.all([
        syncState.status === 'online' ? assistantApi.diagnostics().catch(() => null) : Promise.resolve(null),
        window.mymateDesktop?.getSystemCapabilities?.().catch(() => null) || Promise.resolve(null),
        window.mymateDesktop?.inspectVisibleWindows?.().catch(() => []) || Promise.resolve([]),
      ])
      setSystemDiag({
        checkedAt: new Date().toLocaleTimeString(),
        serverDiag,
        desktopBridge: Boolean(window.mymateDesktop),
        platform: bridgeCaps?.platform || 'web',
        openWindowCount: Array.isArray(visibleWindows) ? visibleWindows.length : 0,
      })
    } finally {
      setDiagLoading(false)
    }
  }

  const refreshProvidersCatalog = async () => {
    if (syncState.status !== 'online' || refreshingProviders) return
    setRefreshingProviders(true)
    try {
      const nextStatus = await assistantApi.refreshModels()
      setProvidersInfo(nextStatus?.providers || [])
      onProviderStatusChange?.(nextStatus)
      setToast({ message: 'AI model catalog and provider status refreshed.', tone: 'success' })
    } catch (err) {
      setToast({ message: err?.message || 'Could not refresh provider catalog.', tone: 'error' })
    } finally {
      setRefreshingProviders(false)
    }
  }

  const selectedProviderMeta = providersInfo.find((p) => p.id === form.defaultProvider) || null

  return (
    <>
      <PageHeader eyebrow="Make it yours" title="Settings" description="Personalize your workspace and keep local data under your control." />
      <form className="settings-layout" onSubmit={save}>
        <div className="settings-main">
          <section className="content-card settings-card"><div className="settings-heading"><span className="summary-icon lavender">☺</span><div><h2>Profile</h2><p>Personalizes how MAX addresses and assists you.</p></div></div><label className="field"><span className="field-label">Your name</span><input value={form.userName} maxLength={80} onChange={(event) => update('userName', event.target.value)} /></label></section>
          <section className="content-card settings-card">
            <div className="settings-heading" style={{ justifyContent: 'space-between', flexWrap: 'wrap', gap: 10 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <span className="summary-icon sky">✦</span>
                <div><h2>AI Provider &amp; Model</h2><p>Select your preferred intelligence provider, default model, and inspect connection diagnostics.</p></div>
              </div>
              <button
                className="button secondary compact"
                type="button"
                disabled={refreshingProviders || syncState.status !== 'online'}
                onClick={refreshProvidersCatalog}
              >
                {refreshingProviders ? 'Refreshing…' : 'Refresh models'}
              </button>
            </div>
            <div className="settings-inline">
              <label className="field">
                <span className="field-label">Default provider</span>
                <select
                  value={form.defaultProvider || 'auto'}
                  onChange={(event) => {
                    const nextProvider = event.target.value
                    update('defaultProvider', nextProvider)
                    update('defaultModel', '')
                  }}
                >
                  <option value="auto">Automatic (best configured)</option>
                  {(providersInfo.length ? providersInfo : [
                    { id: 'openai', label: 'OpenAI', configured: false },
                    { id: 'groq', label: 'Groq', configured: false },
                    { id: 'gemini', label: 'Google Gemini', configured: false },
                    { id: 'anthropic', label: 'Anthropic Claude', configured: false },
                    { id: 'deepseek', label: 'DeepSeek', configured: false },
                    { id: 'mistral', label: 'Mistral', configured: false },
                    { id: 'openrouter', label: 'OpenRouter', configured: false },
                    { id: 'custom', label: 'Custom Endpoint', configured: false },
                  ]).map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.label}{p.configured ? ` (${(p.models || []).length} models)` : ' (Not configured)'}
                    </option>
                  ))}
                </select>
              </label>
              <label className="field">
                <span className="field-label">Default model</span>
                {selectedProviderMeta?.models?.length ? (
                  <select
                    value={form.defaultModel || ''}
                    onChange={(event) => update('defaultModel', event.target.value)}
                  >
                    <option value="">Provider default ({selectedProviderMeta.models[0]})</option>
                    {selectedProviderMeta.models.map((m) => (
                      <option key={m} value={m}>{m}</option>
                    ))}
                  </select>
                ) : (
                  <input
                    value={form.defaultModel || ''}
                    onChange={(event) => update('defaultModel', event.target.value)}
                    placeholder={form.defaultProvider === 'custom' ? 'Enter custom model ID' : 'Provider default'}
                  />
                )}
              </label>
            </div>
            {providersInfo.length > 0 ? (
              <div style={{ display: 'grid', gap: 6, marginTop: 10 }}>
                {providersInfo.map((p) => {
                  const diag = p.diagnostic
                  const diagStatus = !p.configured
                    ? 'Not configured'
                    : p.discoveryError
                      ? p.discoveryError
                      : diag?.issue
                        ? diag.lastErrorMessage || diag.issue
                        : `${(p.models || []).length} verified models (${p.discoverySource === 'live_api' ? 'Live API' : 'Catalog'})`
                  return (
                    <div
                      key={p.id}
                      style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        gap: 10,
                        padding: '8px 10px',
                        border: '1px solid var(--border)',
                        borderRadius: 8,
                        background: 'var(--surface-alt)',
                        fontSize: '0.8rem',
                      }}
                    >
                      <div style={{ minWidth: 0 }}>
                        <strong>{p.label}</strong>
                        <small style={{ display: 'block', color: 'var(--muted)' }}>{diagStatus}</small>
                      </div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexShrink: 0 }}>
                        {diag?.lastLatencyMs ? <small className="muted">{diag.lastLatencyMs}ms</small> : null}
                        <span className="mymate-tag">
                          {!p.configured
                            ? 'Unconfigured'
                            : diag?.issue
                              ? 'Attention'
                              : 'Ready'}
                        </span>
                      </div>
                    </div>
                  )
                })}
              </div>
            ) : null}
            <div style={{ marginTop: 12, paddingTop: 10, borderTop: '1px solid var(--border)' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                <div>
                  <strong style={{ fontSize: '0.86rem' }}>System &amp; Bridge Diagnostics</strong>
                  <small style={{ display: 'block', color: 'var(--muted)' }}>
                    Inspect server, PostgreSQL database, voice engines, desktop bridge, and open windows.
                  </small>
                </div>
                <button
                  type="button"
                  className="button secondary compact"
                  disabled={diagLoading}
                  onClick={runSystemDiagnostics}
                >
                  {diagLoading ? 'Checking…' : 'Run diagnostics'}
                </button>
              </div>
              {systemDiag && (
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))', gap: 8, marginTop: 10, fontSize: '0.78rem' }}>
                  <div style={{ padding: 8, borderRadius: 8, border: '1px solid var(--border)', background: 'var(--surface-alt)' }}>
                    <strong>Server &amp; Database</strong>
                    <div className="muted">
                      {systemDiag.serverDiag?.database
                        ? `${systemDiag.serverDiag.database.status} (${systemDiag.serverDiag.database.latencyMs ?? 0}ms)`
                        : 'Server unreachable / offline'}
                    </div>
                  </div>
                  <div style={{ padding: 8, borderRadius: 8, border: '1px solid var(--border)', background: 'var(--surface-alt)' }}>
                    <strong>Desktop Bridge</strong>
                    <div className="muted">
                      {systemDiag.desktopBridge
                        ? `Active (${systemDiag.platform}, ${systemDiag.openWindowCount} windows)`
                        : 'Web mode only'}
                    </div>
                  </div>
                  <div style={{ padding: 8, borderRadius: 8, border: '1px solid var(--border)', background: 'var(--surface-alt)' }}>
                    <strong>Voice &amp; Speech</strong>
                    <div className="muted">
                      {systemDiag.serverDiag?.voice?.sttConfigured
                        ? 'Cloud STT active · 2s VAD + SAPI'
                        : 'Local SAPI · Cloud STT unconfigured'}
                    </div>
                  </div>
                  <div style={{ padding: 8, borderRadius: 8, border: '1px solid var(--border)', background: 'var(--surface-alt)' }}>
                    <strong>OAuth Connectors</strong>
                    <div className="muted">
                      Google: {systemDiag.serverDiag?.connectors?.googleOAuthConfigured ? 'Configured' : 'Unconfigured'} · Outlook: {systemDiag.serverDiag?.connectors?.microsoftOAuthConfigured ? 'Configured' : 'Unconfigured'}
                    </div>
                  </div>
                </div>
              )}
            </div>
          </section>
          <PersonalContextPanel
            memoryEnabled={form.memoryEnabled !== false}
            onToggleMemory={(enabled) => {
              update('memoryEnabled', enabled)
              actions.updateSettings({ memoryEnabled: enabled })
            }}
          />
          <ShareManagerPanel />
          <section className="content-card settings-card">
            <div className="settings-heading"><span className="summary-icon sky">⇄</span><div><h2>Connected Applications</h2><p>Manage Gmail, Google Calendar, Outlook, and manual city/location preferences in Connected apps.</p></div></div>
            <p className="settings-note">
              {(connectors || []).filter((c) => c.connected).length} connected account{(connectors || []).filter((c) => c.connected).length === 1 ? '' : 's'} active.
            </p>
            <div className="settings-inline">
              <button type="button" className="button secondary" onClick={() => onNavigate?.('connectors')}>
                Manage Connected Apps
              </button>
            </div>
          </section>
          <section className="content-card settings-card">
            <div className="settings-heading"><span className="summary-icon mint">⚙</span><div><h2>Standing Permissions &amp; Desktop Safety</h2><p>Configure app/website launching separately from high-risk actions and local folder access.</p></div></div>
            <label className="toggle-row">
              <span>
                <strong>Allow MAX to open applications and websites without asking.</strong>
                <small>Applies to all installed Windows apps, websites, app switching, and in-site searches. Disabling restores confirmation prompts for every launch.</small>
              </span>
              <input
                type="checkbox"
                checked={form.allowAppWebsiteLaunch !== false}
                onChange={(event) => {
                  const enabled = event.target.checked
                  update('allowAppWebsiteLaunch', enabled)
                  update('autoRunSafeActions', enabled)
                  actions.updateSettings({ allowAppWebsiteLaunch: enabled, autoRunSafeActions: enabled })
                }}
              />
            </label>
            <label className="toggle-row">
              <span><strong>Auto-approve low-risk folder &amp; file inspection</strong><small>Allows read-only listing/reading inside trusted folders without a confirmation prompt</small></span>
              <input type="checkbox" checked={Boolean(form.autoApproveLowRisk)} onChange={(event) => update('autoApproveLowRisk', event.target.checked)} />
            </label>
            <div style={{ padding: '8px 12px', border: '1px solid var(--border)', borderRadius: 8, background: 'var(--surface-alt)', fontSize: '0.82rem', color: 'var(--muted)' }}>
              <strong style={{ color: 'var(--text)', display: 'block', marginBottom: 2 }}>Always requires explicit approval (High Risk):</strong>
              Purchases &amp; reservations · Sending emails or WhatsApp messages · Publishing content · Deleting files · Admin/shell commands · Modifying security settings
            </div>
            <div>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
                <span className="field-label">Trusted folders</span>
                <button type="button" className="button secondary" onClick={handleAddFolder}>+ Add Trusted Folder</button>
              </div>
              {!(form.trustedFolders || []).length ? (
                <p className="settings-note">No trusted folders configured yet.</p>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                  {form.trustedFolders.map((folder) => (
                    <div key={folder} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, padding: '6px 10px', border: '1px solid var(--border)', borderRadius: 8, fontSize: '0.82rem' }}>
                      <span style={{ wordBreak: 'break-all' }}>{folder}</span>
                      <button type="button" className="button ghost" onClick={() => handleRemoveFolder(folder)}>Remove</button>
                    </div>
                  ))}
                </div>
              )}
            </div>
            <p className="settings-note">
              Universal Windows App &amp; Website Launcher discovers installed Start Menu apps, Microsoft Store apps, App Paths, registered URI handlers, and official websites automatically. Command shells remain restricted.
            </p>
          </section>
          <section className="content-card settings-card"><div className="settings-heading"><span className="summary-icon peach">◷</span><div><h2>Notifications &amp; Background Assistant</h2><p>Control Windows tray operation, startup login launch, global summon hotkey, and reminder alerts.</p></div></div>
            <label className="toggle-row"><span><strong>Minimize &amp; close to system tray</strong><small>Keep MAX ready in the Windows system tray when closing the window</small></span><input type="checkbox" checked={form.minimizeToTray !== false} onChange={(event) => update('minimizeToTray', event.target.checked)} /></label>
            <label className="toggle-row"><span><strong>Start automatically when Windows logs in</strong><small>Launch silently into the tray so MAX stays available</small></span><input type="checkbox" checked={Boolean(form.launchOnStartup)} onChange={(event) => update('launchOnStartup', event.target.checked)} /></label>
            <label className="toggle-row"><span><strong>Desktop notifications</strong><small>Show enabled reminders and background task completion alerts</small></span><input type="checkbox" checked={form.notificationsEnabled} onChange={(event) => update('notificationsEnabled', event.target.checked)} /></label>
            <label className="toggle-row"><span><strong>Pause proactive background activity</strong><small>Stops new proactive work. Existing reminders remain under your direct control.</small></span><input type="checkbox" checked={form.backgroundActivityEnabled === false} onChange={(event) => update('backgroundActivityEnabled', !event.target.checked)} /></label>
            <label className="toggle-row"><span><strong>Helpful project follow-ups</strong><small>Allow MAX to suggest a next step from projects you have already created; it never creates tasks or takes actions.</small></span><input type="checkbox" checked={form.proactiveSuggestionsEnabled !== false} onChange={(event) => update('proactiveSuggestionsEnabled', event.target.checked)} /></label>
            <label className="toggle-row"><span><strong>Quiet hours</strong><small>Silence proactive background alerts during this window. Scheduled reminders keep their own explicit schedule.</small></span><input type="checkbox" checked={Boolean(form.quietHoursEnabled)} onChange={(event) => update('quietHoursEnabled', event.target.checked)} /></label>
            <div className="settings-inline">
              <label className="field">
                <span className="field-label">Global summon shortcut</span>
                <select value={form.globalShortcut || 'Alt+Space'} onChange={(event) => update('globalShortcut', event.target.value)}>
                  {(bgMeta.allowedShortcuts || ['Alt+Space', 'CommandOrControl+Shift+Space', 'CommandOrControl+Alt+M', 'CommandOrControl+Shift+M']).map((sc) => (
                    <option key={sc} value={sc}>{sc}</option>
                  ))}
                </select>
              </label>
              <label className="field"><span className="field-label">Default reminder time</span><input type="time" value={form.defaultReminderTime} onChange={(event) => update('defaultReminderTime', event.target.value)} /></label>
              <label className="field"><span className="field-label">Quiet from</span><input type="time" value={form.quietHoursStart || '22:00'} disabled={!form.quietHoursEnabled} onChange={(event) => update('quietHoursStart', event.target.value)} /></label>
              <label className="field"><span className="field-label">Quiet until</span><input type="time" value={form.quietHoursEnd || '07:00'} disabled={!form.quietHoursEnabled} onChange={(event) => update('quietHoursEnd', event.target.value)} /></label>
              <button className="button ghost" type="button" onClick={async () => { const result = await testDesktopNotification(); setToast({ message: result.shown ? 'Test notification sent.' : 'Open MAX in Electron to test native notifications.', tone: result.shown ? 'success' : 'error' }) }}>Send test notification</button>
            </div>
            {bgMeta.supported ? (
              <p className="settings-note">
                {bgMeta.shortcutRegistered === false
                  ? `Shortcut “${form.globalShortcut || 'Alt+Space'}” is already reserved by Windows or another app — choose CommandOrControl+Shift+Space or CommandOrControl+Alt+M and save.`
                  : `Active summon hotkey: ${form.globalShortcut || 'Alt+Space'} (brings MAX to chat from anywhere).`}
              </p>
            ) : (
              <p className="settings-note">System tray, autostart, and global hotkeys activate inside the Electron desktop app.</p>
            )}
          </section>
          <section className="content-card settings-card"><div className="settings-heading"><span className="summary-icon sky">☀</span><div><h2>Daily briefing</h2><p>Choose the information MAX prepares when you request or schedule your briefing. Weather and news remain off unless you enable them.</p></div></div>
            <label className="toggle-row"><span><strong>Schedule a daily briefing</strong><small>MAX prepares your briefing at the chosen time while it is running.</small></span><input type="checkbox" checked={Boolean(form.briefingEnabled)} onChange={(event) => update('briefingEnabled', event.target.checked)} /></label>
            <div className="settings-inline"><label className="field"><span className="field-label">Briefing time</span><input type="time" value={form.briefingTime || '08:00'} disabled={!form.briefingEnabled} onChange={(event) => update('briefingTime', event.target.value)} /></label></div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: 8 }}>
              {[['briefingCalendar', 'Calendar'], ['briefingTasks', 'Pending tasks'], ['briefingReminders', 'Reminders'], ['briefingProjects', 'Project updates'], ['briefingWeather', 'Weather (opt in)'], ['briefingNews', 'News (opt in)']].map(([key, label]) => <label key={key} style={{ display: 'flex', gap: 8, alignItems: 'center' }}><input type="checkbox" checked={Boolean(form[key])} onChange={(event) => update(key, event.target.checked)} /><span>{label}</span></label>)}
            </div>
          </section>
          <section className="content-card settings-card">
            <div className="settings-heading"><span className="summary-icon lavender">♫</span><div><h2>Voice assistant</h2><p>Choose how MAX listens and answers after push-to-talk. You can begin a request with “Hey Max”.</p></div></div>
            <div className="toggle-row"><span><strong>Automatic voice submission</strong><small>A clear transcript is submitted when you stop speaking. Silence and unclear recordings are never sent.</small></span><strong>Always on</strong></div>
            <label className="toggle-row"><span><strong>Speak voice answers</strong><small>Read the answer aloud after a microphone request</small></span><input type="checkbox" checked={form.voiceRepliesEnabled} onChange={(event) => update('voiceRepliesEnabled', event.target.checked)} /></label>
            <label className="toggle-row">
              <span><strong>Launch apps and websites immediately from voice &amp; chat</strong><small>Synced with Standing Permissions above. File writes, emails, purchases, and deletes still require explicit confirmation.</small></span>
              <input
                type="checkbox"
                checked={form.allowAppWebsiteLaunch !== false}
                onChange={(event) => {
                  const enabled = event.target.checked
                  update('allowAppWebsiteLaunch', enabled)
                  update('autoRunSafeActions', enabled)
                  actions.updateSettings({ allowAppWebsiteLaunch: enabled, autoRunSafeActions: enabled })
                }}
              />
            </label>
            <label className="toggle-row">
              <span>
                <strong>Local wake-word (“Hey Max”)</strong>
                <small>
                  {voiceCapabilities.wakeWordSupported
                    ? 'Optional hands-free wake listener using local SpeechRecognition only. Never streams continuous audio to cloud APIs.'
                    : `Hands-free wake-word detection is unavailable inside the Windows Electron runtime. Summon MAX anytime with ${form.globalShortcut || 'Alt+Space'}, then click the mic for 2s auto-submit voice.`}
                </small>
              </span>
              <input
                type="checkbox"
                checked={voiceCapabilities.wakeWordSupported && Boolean(form.wakeWordEnabled)}
                disabled={!voiceCapabilities.wakeWordSupported}
                onChange={(event) => {
                  const enabled = event.target.checked
                  update('wakeWordEnabled', enabled)
                  actions.updateSettings({ wakeWordEnabled: enabled })
                }}
              />
            </label>
            <div className="settings-inline voice-selection-row">
              <label className="field">
                <span className="field-label">Microphone input</span>
                <select value={form.microphoneDeviceId} onChange={(event) => update('microphoneDeviceId', event.target.value)}>
                  <option value="">Windows default microphone</option>
                  {microphones.map((device, index) => (
                    <option value={device.deviceId} key={device.deviceId}>
                      {device.label || `Microphone ${index + 1}`}
                    </option>
                  ))}
                </select>
              </label>
              <button className="button ghost" type="button" disabled={microphoneLoading} onClick={detectMicrophones}>
                {microphoneLoading ? 'Checking…' : 'Detect microphones'}
              </button>
            </div>
            <p className="settings-note">If the transcript is unrelated to what you say, detect microphones and select your headset or built-in microphone instead of Stereo Mix or a virtual audio device.</p>
            <div className="settings-inline voice-selection-row">
              <label className="field">
                <span className="field-label">MAX voice</span>
                <select value={form.assistantVoice} onChange={(event) => selectAssistantVoice(event.target.value)}>
                  <optgroup label="Female voices">
                    {ASSISTANT_VOICES.filter((voice) => voice.gender === 'female').map((voice) => (
                      <option value={voice.id} key={voice.id}>
                        {voice.name} — {voice.description}{voice.custom ? ' (Requires custom server voice ID)' : ''}
                      </option>
                    ))}
                  </optgroup>
                  <optgroup label="Male voices">
                    {ASSISTANT_VOICES.filter((voice) => voice.gender === 'male').map((voice) => (
                      <option value={voice.id} key={voice.id}>{voice.name} — {voice.description}</option>
                    ))}
                  </optgroup>
                </select>
              </label>
              <label className="field">
                <span className="field-label">Speaking speed</span>
                <select value={String(form.voiceSpeed ?? 1)} onChange={(event) => update('voiceSpeed', Number(event.target.value))}>
                  <option value="0.85">0.85x · Calm</option>
                  <option value="1">1.0x · Natural</option>
                  <option value="1.15">1.15x · Crisp</option>
                  <option value="1.3">1.3x · Fast</option>
                </select>
              </label>
              <button
                className="button ghost"
                type="button"
                onClick={voicePreviewBusy ? voicePreview.stopSpeaking : previewAssistantVoice}
              >
                {voicePreview.speechState === 'preparing'
                  ? 'Preparing preview…'
                  : voicePreview.speechState === 'playing'
                    ? 'Stop voice test'
                    : 'Test selected voice'}
              </button>
            </div>
            {!voiceCapabilities.customVoiceConfigured && (
              <p className="settings-note">MAX's custom Tamil female voice appears after its approved consent and custom voice ID are configured on the server.</p>
            )}
          </section>
          <section className="content-card settings-card">
            <div className="settings-heading"><span className="summary-icon sky">@</span><div><h2>Mail &amp; Webmail Shortcut</h2><p>Choose your default webmail shortcut when opening email in your browser.</p></div></div>
            <div className="settings-inline">
              <label className="field">
                <span className="field-label">Mail service</span>
                <select value={form.collegeMailProvider} onChange={(event) => update('collegeMailProvider', event.target.value)}>
                  <option value="gmail">Gmail / Google Workspace</option>
                  <option value="outlook">Outlook / Microsoft 365</option>
                </select>
              </label>
              <label className="field">
                <span className="field-label">Default email account</span>
                <input
                  type="email"
                  value={form.collegeMailAccount}
                  maxLength={254}
                  placeholder="you@example.com"
                  autoComplete="email"
                  onChange={(event) => update('collegeMailAccount', event.target.value)}
                />
              </label>
            </div>
            <p className="settings-note">For AI email reading and sending, use Connected Accounts above to link Gmail or Outlook securely with OAuth.</p>
          </section>
          <section className="content-card settings-card">
            <div className="settings-heading"><span className="summary-icon mint">★</span><div><h2>Desktop pet</h2><p>Choose Kavi, Nila, or Miko. Kavi is the default companion.</p></div></div>
            <label className="toggle-row"><span><strong>Show desktop pet</strong><small>You can also hide it instantly with its × button</small></span><input type="checkbox" checked={form.petVisible} onChange={(event) => update('petVisible', event.target.checked)} /></label>
            <div className="pet-choice-grid" role="radiogroup" aria-label="Desktop pet character">
              {PET_CHOICES.map((pet) => (
                <label className={`pet-choice ${form.petCharacter === pet.id ? 'active' : ''}`} key={pet.id}>
                  <input type="radio" name="petCharacter" value={pet.id} checked={form.petCharacter === pet.id} onChange={() => update('petCharacter', pet.id)} />
                  <span className={`pet-choice-icon ${pet.id}`} aria-hidden="true">{pet.symbol}</span>
                  <span><strong>{pet.name}</strong><small>{pet.description}</small></span>
                </label>
              ))}
            </div>
            <p className="settings-note">Save settings to update the floating pet. Click it to reopen MAX, drag it to move, or right-click and choose Close pet.</p>
          </section>
          <section className="content-card settings-card"><div className="settings-heading"><span className="summary-icon mint">✦</span><div><h2>Daily planning</h2><p>Tell the deterministic planner when you are available.</p></div></div><div className="settings-inline"><label className="field"><span className="field-label">Available from</span><input type="time" value={form.availableStart} onChange={(event) => update('availableStart', event.target.value)} /></label><label className="field"><span className="field-label">Until</span><input type="time" value={form.availableEnd} onChange={(event) => update('availableEnd', event.target.value)} /></label><label className="field"><span className="field-label">Week starts on</span><select value={form.weekStartsOn} onChange={(event) => update('weekStartsOn', Number(event.target.value))}><option value={1}>Monday</option><option value={0}>Sunday</option></select></label></div></section>
          <section className="content-card settings-card"><div className="settings-heading"><span className="summary-icon sky">⇄</span><div><h2>Backup and cache</h2><p>Export a readable snapshot of this synchronized device cache.</p></div></div><div className="backup-actions"><button className="button secondary" type="button" onClick={() => { downloadBackup(data); setToast({ message: 'Cache snapshot exported.', tone: 'success' }) }}>↓ Export cache snapshot</button><button className="button ghost" type="button" disabled={Boolean(user)} onClick={() => fileRef.current?.click()}>↑ Import local backup</button><input ref={fileRef} className="sr-only" type="file" accept="application/json,.json" onChange={readImport} /></div><p className="settings-note">Cloud accounts cannot replace PostgreSQL data from a desktop JSON file. Production database restores belong in the backend recovery process.</p></section>
          <section className="content-card settings-card danger-zone"><div className="settings-heading"><span className="summary-icon red">!</span><div><h2>Local data controls</h2><p>Clearing the cache does not delete server records.</p></div></div><div><button className="button danger-outline" type="button" onClick={() => setConfirmReset(true)}>Clear local cache</button><button className="button ghost" type="button" onClick={logout}>Sign out</button></div></section>
        </div>
        <aside className="settings-side">
          <section className="content-card appearance-card">
            <h2>Appearance</h2>
            <p>Minimal dark neutral interface by default, with optional light appearance.</p>
            <span className="appearance-label">Display mode</span>
            <div className="theme-options theme-mode-options">
              <label className={form.theme !== 'light' ? 'active' : ''}>
                <input type="radio" name="theme" value="dark" checked={form.theme !== 'light'} onChange={() => selectThemeMode('dark')} />
                <span className="theme-preview dark-preview"><i /><i /><i /></span>
                <strong>Dark (Default)</strong>
              </label>
              <label className={form.theme === 'light' ? 'active' : ''}>
                <input type="radio" name="theme" value="light" checked={form.theme === 'light'} onChange={() => selectThemeMode('light')} />
                <span className="theme-preview day-preview"><i /><i /><i /></span>
                <strong>Light</strong>
              </label>
            </div>
            <p className="settings-note">Appearance preference syncs to your account and applies immediately.</p>
            <div style={{ marginTop: 14, paddingTop: 12, borderTop: '1px solid var(--border)' }}>
              <label className="toggle-row">
                <span>
                  <strong>Seasonal atmosphere</strong>
                  <small>
                    Current season: {SEASON_CATALOG[detectSeason(new Date(), form.seasonRegion || 'india')]?.label || 'Winter'}
                  </small>
                </span>
                <input
                  type="checkbox"
                  checked={form.seasonalEffectsEnabled !== false}
                  onChange={(event) => {
                    const enabled = event.target.checked
                    update('seasonalEffectsEnabled', enabled)
                    actions.updateSettings({ seasonalEffectsEnabled: enabled })
                  }}
                />
              </label>
              <label className="field" style={{ marginTop: 8 }}>
                <span className="field-label">Seasonal calendar</span>
                <select
                  value={form.seasonRegion || 'india'}
                  disabled={form.seasonalEffectsEnabled === false}
                  onChange={(event) => {
                    const nextRegion = event.target.value
                    update('seasonRegion', nextRegion)
                    actions.updateSettings({ seasonRegion: nextRegion })
                  }}
                >
                  {SEASON_REGIONS.map((region) => (
                    <option key={region.id} value={region.id}>{region.label}</option>
                  ))}
                </select>
              </label>
            </div>
          </section>
          <button className="button primary save-settings" type="submit">Save settings</button>
          <section className="about-box"><MaxLogo variant="icon" size="about" alt="MAX" /><div><strong>MAX</strong><small>Version {version} · Your Personal AI. Your Computer. Your World.</small></div></section>
        </aside>
      </form>
      <ConfirmDialog open={confirmReset} title="Clear the local cache?" message="Cached records and local-only plans will be removed, then server-owned data will synchronize again. This does not delete cloud records." confirmLabel="Clear cache" onCancel={() => setConfirmReset(false)} onConfirm={() => { actions.resetData(); setConfirmReset(false) }} />
      <ConfirmDialog open={Boolean(pendingImport)} title="Replace all current data?" message="The validated backup will replace everything in this local workspace. This cannot be undone unless you export a backup first." confirmLabel="Import and replace" tone="primary" onCancel={() => setPendingImport(null)} onConfirm={() => { actions.importData(pendingImport); setPendingImport(null); setToast({ message: 'Backup restored successfully.', tone: 'success' }) }} />
      <Toast message={toast.message} tone={toast.tone} onDismiss={() => setToast({ message: '', tone: 'success' })} />
    </>
  )
}
