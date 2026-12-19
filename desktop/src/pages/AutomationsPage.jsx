import { useEffect, useState } from 'react'
import { FolderOpen, Settings2, XCircle } from 'lucide-react'
import AgentPage from './AgentPage.jsx'
import PageHeader from '../components/common/PageHeader.jsx'
import { useAppData } from '../context/AppDataContext.jsx'
import {
  cancelDesktopBackgroundTask,
  clearCompletedDesktopBackgroundTasks,
  getBackgroundAssistantStatus,
} from '../services/desktopService.js'
import { proactiveAssistantApi } from '../services/proactiveAssistantApi.js'

export default function AutomationsPage({ onNavigate }) {
  const { reminders, settings } = useAppData()
  const [section, setSection] = useState('agent')
  const [bgStatus, setBgStatus] = useState({
    config: { minimizeToTray: true, launchOnStartup: false, globalShortcut: 'Alt+Space' },
    activeCount: 0,
    recoveredCount: 0,
    tasks: [],
  })
  const [briefing, setBriefing] = useState(null)
  const [briefingBusy, setBriefingBusy] = useState(false)
  const [briefingError, setBriefingError] = useState('')

  useEffect(() => {
    let active = true
    getBackgroundAssistantStatus()
      .then((res) => { if (active && res) setBgStatus(res) })
      .catch(() => {})
    const unsub = window.mymateDesktop?.onBackgroundStatusChanged?.((next) => {
      if (active && next) setBgStatus((prev) => ({ ...prev, ...next }))
    })
    return () => {
      active = false
      unsub?.()
    }
  }, [])

  const recurringRoutines = (reminders || []).filter((r) => r.enabled && r.repeat && r.repeat !== 'none')
  const bgTasks = Array.isArray(bgStatus.tasks) ? bgStatus.tasks : []
  const prepareBriefing = async () => {
    setBriefingBusy(true)
    setBriefingError('')
    try {
      setBriefing(await proactiveAssistantApi.briefing({ weather: settings.briefingWeather, news: settings.briefingNews }))
    } catch (error) {
      setBriefingError(error?.message || 'Could not prepare the briefing.')
    } finally {
      setBriefingBusy(false)
    }
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      <PageHeader
        eyebrow="Desktop & Background Execution"
        title="Automations"
        description="Run trusted Windows computer actions, monitor background tasks, and inspect scheduled routines."
        actions={(
          <div style={{ display: 'flex', gap: 8 }}>
            <button type="button" className="button secondary compact" onClick={() => onNavigate?.('files')}>
              <FolderOpen size={14} />
              <span>Files Library</span>
            </button>
            <button type="button" className="button ghost compact" onClick={() => onNavigate?.('settings')}>
              <Settings2 size={14} />
              <span>Background Settings</span>
            </button>
          </div>
        )}
      />

      <section className="content-card" style={{ display: 'flex', gap: 14, flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between' }}>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <span className="mymate-tag">
            Tray mode: {settings?.minimizeToTray !== false ? 'Enabled' : 'Disabled'}
          </span>
          <span className="mymate-tag">
            Active routines: {recurringRoutines.length}
          </span>
          <span className="mymate-tag">
            Trusted folders: {(settings?.trustedFolders || []).length}
          </span>
          <span className="mymate-tag">
            Global hotkey: {settings?.globalShortcut || bgStatus.config?.globalShortcut || 'Alt+Space'}
          </span>
        </div>

        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
          <button
            type="button"
            className={`button compact ${section === 'agent' ? 'primary' : 'ghost'}`}
            onClick={() => setSection('agent')}
          >
            Computer Agent &amp; Audit
          </button>
          <button
            type="button"
            className={`button compact ${section === 'background' ? 'primary' : 'ghost'}`}
            onClick={() => setSection('background')}
          >
            Background Tasks ({bgTasks.length})
          </button>
          <button
            type="button"
            className={`button compact ${section === 'routines' ? 'primary' : 'ghost'}`}
            onClick={() => setSection('routines')}
          >
            Scheduled Routines ({recurringRoutines.length})
          </button>
        </div>
      </section>

      {section === 'agent' && <AgentPage />}

      {section === 'background' && (
        <section className="content-card">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, flexWrap: 'wrap', marginBottom: 12 }}>
            <div>
              <h2>Background Tasks &amp; Recovery</h2>
              <p className="muted" style={{ margin: 0 }}>Tracks running tasks, notifies you on completion when minimized to tray, and marks interrupted jobs safely after restarts.</p>
            </div>
            {bgTasks.some((t) => ['completed', 'failed', 'cancelled'].includes(t.status)) && (
              <button
                type="button"
                className="button ghost compact"
                onClick={async () => {
                  const next = await clearCompletedDesktopBackgroundTasks()
                  if (next) setBgStatus((prev) => ({ ...prev, ...next }))
                }}
              >
                Clear finished
              </button>
            )}
          </div>
          {bgStatus.recoveredCount > 0 && (
            <div className="mymate-status-banner" role="status" style={{ marginBottom: 10 }}>
              <span>{bgStatus.recoveredCount} background task{bgStatus.recoveredCount === 1 ? '' : 's'} had been running when MAX closed and now need your approval before resuming.</span>
            </div>
          )}
          {bgTasks.length === 0 ? (
            <p className="muted">No background tasks recorded in this session yet.</p>
          ) : (
            <div style={{ display: 'grid', gap: 8 }}>
              {bgTasks.map((task) => (
                <div
                  key={task.id}
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    gap: 10,
                    padding: '10px 12px',
                    borderRadius: 8,
                    border: '1px solid var(--border)',
                    background: 'var(--surface-alt)',
                  }}
                >
                  <div style={{ minWidth: 0 }}>
                    <strong>{task.title}</strong>
                    {task.detail && <small style={{ display: 'block', color: 'var(--muted)' }}>{task.detail}</small>}
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <span className="mymate-tag">{String(task.status || 'waiting').replace('_', ' ')}</span>
                    {['waiting', 'running', 'needs_approval'].includes(task.status) && (
                      <button
                        type="button"
                        className="button ghost compact"
                        onClick={() => void cancelDesktopBackgroundTask(task.id)}
                        title="Cancel background task"
                      >
                        <XCircle size={13} />
                        <span>Cancel</span>
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {section === 'routines' && (
        <section className="content-card">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}><div><h2>Active Recurring Routines</h2>
          <p className="muted">Recurring reminders fire through the Windows background notification scheduler.</p>
          </div><button type="button" className="button secondary compact" disabled={briefingBusy} onClick={prepareBriefing}>{briefingBusy ? 'Preparing…' : 'Prepare today’s briefing'}</button></div>
          {briefingError ? <p className="danger-text">{briefingError}</p> : null}
          {briefing ? <div className="mymate-status-banner" style={{ margin: '10px 0' }}><strong>Today’s briefing · {briefing.date}</strong><span>{briefing.calendar.length} calendar item(s), {briefing.pendingTasks.length} open task(s), {briefing.reminders.length} reminder(s), and {briefing.projects.length} active project(s).</span>{briefing.requestedIntegrations.weather || briefing.requestedIntegrations.news ? <small>Weather/news are enabled, but no provider is connected yet—MAX did not invent an update.</small> : null}</div> : null}
          {recurringRoutines.length === 0 ? (
            <p className="muted">No active recurring routines yet. Ask MAX in chat to schedule a daily or weekly reminder.</p>
          ) : (
            <div style={{ display: 'grid', gap: 8, marginTop: 10 }}>
              {recurringRoutines.map((item) => (
                <div
                  key={item.id}
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    padding: '10px 12px',
                    borderRadius: 8,
                    border: '1px solid var(--border)',
                    background: 'var(--surface-alt)',
                  }}
                >
                  <div>
                    <strong>{item.title}</strong>
                    <small style={{ display: 'block', color: 'var(--muted)' }}>
                      {item.date} at {item.time} · Repeats {item.repeat}
                    </small>
                  </div>
                  <span className="mymate-tag">Scheduled</span>
                </div>
              ))}
            </div>
          )}
        </section>
      )}
    </div>
  )
}
