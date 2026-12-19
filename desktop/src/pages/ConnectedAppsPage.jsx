import { useCallback, useEffect, useState } from 'react'
import PageHeader from '../components/common/PageHeader.jsx'
import Toast from '../components/common/Toast.jsx'
import { useAppData } from '../context/AppDataContext.jsx'
import { connectorApi } from '../services/connectorApi.js'

export default function ConnectedAppsPage({ onConnectorsChanged = null }) {
  const { settings, actions } = useAppData()
  const [connectors, setConnectors] = useState([])
  const [busyProvider, setBusyProvider] = useState('')
  const [mailProvider, setMailProvider] = useState(settings?.collegeMailProvider || 'gmail')
  const [mailAccount, setMailAccount] = useState(settings?.collegeMailAccount || '')
  const [manualLocation, setManualLocation] = useState(settings?.manualLocation || '')
  const [locationPermission, setLocationPermission] = useState(Boolean(settings?.locationPermission))
  const [refreshingConnectors, setRefreshingConnectors] = useState(false)
  const [toast, setToast] = useState({ message: '', tone: 'success' })

  const loadConnectors = useCallback(async ({ showFeedback = false } = {}) => {
    setRefreshingConnectors(true)
    try {
      const res = await connectorApi.status()
      setConnectors(Array.isArray(res) ? res : (res?.providers || []))
      if (showFeedback) {
        setToast({ message: 'Connected account status refreshed.', tone: 'success' })
      }
    } catch {
      setConnectors([])
      if (showFeedback) {
        setToast({ message: 'Could not reach MAX server to check OAuth status.', tone: 'error' })
      }
    } finally {
      setRefreshingConnectors(false)
    }
  }, [])

  useEffect(() => {
    void loadConnectors()
  }, [loadConnectors])

  useEffect(() => {
    setMailProvider(settings?.collegeMailProvider || 'gmail')
    setMailAccount(settings?.collegeMailAccount || '')
    setManualLocation(settings?.manualLocation || '')
    setLocationPermission(Boolean(settings?.locationPermission))
  }, [settings?.collegeMailAccount, settings?.collegeMailProvider, settings?.locationPermission, settings?.manualLocation])

  const connect = async (provider) => {
    setBusyProvider(provider)
    try {
      const res = await connectorApi.authorize(provider)
      if (res?.authorizationUrl) {
        window.open(res.authorizationUrl, '_blank', 'noopener,noreferrer')
        setToast({ message: `Opened ${provider} OAuth authorization in your browser.`, tone: 'success' })
      }
      await loadConnectors()
      onConnectorsChanged?.()
    } catch (err) {
      setToast({ message: err?.message || `Unable to start ${provider} OAuth setup.`, tone: 'error' })
    } finally {
      setBusyProvider('')
    }
  }

  const disconnect = async (provider) => {
    setBusyProvider(provider)
    try {
      await connectorApi.disconnect(provider)
      await loadConnectors()
      onConnectorsChanged?.()
      setToast({ message: `${provider} account disconnected.`, tone: 'success' })
    } catch (err) {
      setToast({ message: err?.message || `Could not disconnect ${provider}.`, tone: 'error' })
    } finally {
      setBusyProvider('')
    }
  }

  const savePreferences = (event) => {
    event.preventDefault()
    if (mailAccount.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(mailAccount.trim())) {
      setToast({ message: 'Enter a valid email address for the webmail shortcut.', tone: 'error' })
      return
    }
    actions.updateSettings({
      collegeMailProvider: mailProvider,
      collegeMailAccount: mailAccount.trim().toLowerCase(),
      manualLocation: manualLocation.trim(),
      locationPermission,
    })
    setToast({ message: 'Connected app preferences saved.', tone: 'success' })
  }

  const list = connectors.length ? connectors : [
    { provider: 'google', label: 'Google (Gmail & Calendar)', oauthConfigured: false, connected: false },
    { provider: 'microsoft', label: 'Microsoft (Outlook & Calendar)', oauthConfigured: false, connected: false },
  ]

  return (
    <div style={{ display: 'grid', gap: 18 }}>
      <PageHeader
        eyebrow="Integrations"
        title="Connected Apps"
        description="Connect external email, calendar, and web context safely with explicit permissions."
      />

      <section className="content-card">
        <div className="settings-heading" style={{ justifyContent: 'space-between', flexWrap: 'wrap', gap: 10 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <span className="summary-icon sky">⇄</span>
            <div>
              <h2>OAuth Accounts</h2>
              <p>Read inbox messages, prepare drafts, send confirmation-gated emails, and sync calendar events using encrypted server tokens.</p>
            </div>
          </div>
          <button
            type="button"
            className="button secondary compact"
            disabled={refreshingConnectors}
            onClick={() => void loadConnectors({ showFeedback: true })}
          >
            {refreshingConnectors ? 'Refreshing…' : 'Refresh status'}
          </button>
        </div>

        <div style={{ display: 'grid', gap: 10 }}>
          {list.map((conn) => {
            const hasSessionError = conn.status === 'ERROR'
            const statusLabel = conn.connected
              ? 'Connected'
              : hasSessionError
                ? 'Needs Reconnect'
                : conn.oauthConfigured
                  ? 'Ready'
                  : 'Credentials Required'
            const envVars = Array.isArray(conn.requiredEnvVars) && conn.requiredEnvVars.length
              ? conn.requiredEnvVars.join(', ')
              : (String(conn.provider).toUpperCase() === 'GOOGLE'
                ? 'GOOGLE_OAUTH_CLIENT_ID, GOOGLE_OAUTH_CLIENT_SECRET'
                : 'MICROSOFT_OAUTH_CLIENT_ID, MICROSOFT_OAUTH_CLIENT_SECRET')
            return (
              <div
                key={conn.provider}
                style={{
                  display: 'grid',
                  gap: 8,
                  padding: '12px 14px',
                  border: '1px solid var(--border)',
                  borderRadius: 10,
                  background: 'var(--surface-alt)',
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
                  <div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                      <strong>{conn.label}</strong>
                      <span className="mymate-tag">{statusLabel}</span>
                    </div>
                    <small style={{ display: 'block', color: 'var(--muted)', marginTop: 2 }}>
                      {conn.connected
                        ? `Connected as ${conn.email || 'Authorized account'}${conn.lastSyncedAt ? ` · Last synced ${new Date(conn.lastSyncedAt).toLocaleString()}` : ''}`
                        : hasSessionError
                          ? 'Stored OAuth session expired or was revoked. Reconnect cleanly below.'
                          : conn.oauthConfigured
                            ? 'Server OAuth credentials detected. Click Connect to authorize with OAuth 2.0 PKCE.'
                            : `OAuth not configured in server/.env (${envVars}). Inbox reads and OAuth sends stay disabled until configured.`}
                    </small>
                  </div>
                  <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                    {conn.connected ? (
                      <button
                        type="button"
                        className="button danger-outline compact"
                        disabled={busyProvider === conn.provider}
                        onClick={() => disconnect(conn.provider)}
                      >
                        {busyProvider === conn.provider ? 'Working…' : 'Disconnect'}
                      </button>
                    ) : hasSessionError ? (
                      <>
                        <button
                          type="button"
                          className="button secondary compact"
                          disabled={busyProvider === conn.provider || !conn.oauthConfigured}
                          onClick={() => connect(conn.provider)}
                        >
                          {busyProvider === conn.provider ? 'Opening…' : 'Reconnect'}
                        </button>
                        <button
                          type="button"
                          className="button ghost compact"
                          disabled={busyProvider === conn.provider}
                          onClick={() => disconnect(conn.provider)}
                        >
                          Disconnect
                        </button>
                      </>
                    ) : (
                      <button
                        type="button"
                        className="button secondary compact"
                        disabled={busyProvider === conn.provider || !conn.oauthConfigured}
                        onClick={() => connect(conn.provider)}
                      >
                        {busyProvider === conn.provider ? 'Opening…' : 'Connect'}
                      </button>
                    )}
                  </div>
                </div>
                {!conn.oauthConfigured && (
                  <details style={{ fontSize: '0.78rem', color: 'var(--muted)' }}>
                    <summary style={{ cursor: 'pointer', color: 'var(--text)' }}>OAuth Setup Requirements</summary>
                    <div style={{ marginTop: 6, display: 'grid', gap: 4 }}>
                      <span>1. Register an OAuth 2.0 app with callback URI: <code>{conn.redirectUri || `http://127.0.0.1:5000/api/connectors/${String(conn.provider).toLowerCase()}/callback`}</code></span>
                      <span>2. Add <code>{envVars}</code> to <code>server/.env</code> and restart the MAX backend server.</span>
                      <span>3. Refresh status here and click <strong>Connect</strong>. Sending emails always requires explicit confirmation.</span>
                    </div>
                  </details>
                )}
              </div>
            )
          })}
        </div>
      </section>

      <form className="content-card" onSubmit={savePreferences}>
        <div className="settings-heading">
          <span className="summary-icon mint">@</span>
          <div>
            <h2>Webmail &amp; Location Defaults</h2>
            <p>Configure default webmail launching and manual city context for travel &amp; local search.</p>
          </div>
        </div>
        <div className="settings-inline">
          <label className="field">
            <span className="field-label">Default webmail</span>
            <select value={mailProvider} onChange={(e) => setMailProvider(e.target.value)}>
              <option value="gmail">Gmail / Google Workspace</option>
              <option value="outlook">Outlook / Microsoft 365</option>
            </select>
          </label>
          <label className="field">
            <span className="field-label">Default email account (optional)</span>
            <input
              type="email"
              value={mailAccount}
              placeholder="you@domain.com"
              onChange={(e) => setMailAccount(e.target.value)}
            />
          </label>
          <label className="field">
            <span className="field-label">Manual default city / location</span>
            <input
              type="text"
              maxLength={120}
              value={manualLocation}
              placeholder="e.g. Chennai, IN"
              onChange={(e) => setManualLocation(e.target.value)}
            />
          </label>
        </div>
        <label className="toggle-row" style={{ marginTop: 12 }}>
          <span>
            <strong>Allow location access for nearby booking &amp; ticket search</strong>
            <small>Uses your manual city first; permits browser location only when requested explicitly.</small>
          </span>
          <input
            type="checkbox"
            checked={locationPermission}
            onChange={(e) => setLocationPermission(e.target.checked)}
          />
        </label>
        <div style={{ marginTop: 12 }}>
          <button type="submit" className="button primary compact">Save preferences</button>
        </div>
      </form>

      <Toast message={toast.message} tone={toast.tone} onDismiss={() => setToast({ message: '', tone: 'success' })} />
    </div>
  )
}
