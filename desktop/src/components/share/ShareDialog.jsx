import { useEffect, useState } from 'react'
import { Check, Copy, ExternalLink, ShieldAlert, Trash2 } from 'lucide-react'
import Modal from '../common/Modal.jsx'
import { shareApi } from '../../services/shareApi.js'

export default function ShareDialog({ open, target = null, onClose }) {
  const [title, setTitle] = useState('')
  const [accessMode, setAccessMode] = useState('READ_ONLY_LINK')
  const [expiresInHours, setExpiresInHours] = useState('168')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [created, setCreated] = useState(null)
  const [copied, setCopied] = useState(false)
  const [previewOpen, setPreviewOpen] = useState(false)

  useEffect(() => {
    if (!open || !target) return
    setTitle(target.title || 'MAX Shared Output')
    setAccessMode('READ_ONLY_LINK')
    setExpiresInHours('168')
    setError('')
    setCreated(null)
    setCopied(false)
    setPreviewOpen(false)
  }, [open, target])

  const handleCreate = async (event) => {
    event.preventDefault()
    if (!target || busy) return
    setBusy(true)
    setError('')
    try {
      const res = await shareApi.create({
        resourceType: target.resourceType,
        resourceId: target.resourceId || null,
        title: title.trim() || 'MAX Shared Output',
        content: target.content,
        metadata: target.metadata,
        accessMode,
        expiresInHours: expiresInHours === 'never' ? null : Number(expiresInHours),
      })
      setCreated(res)
    } catch (err) {
      setError(err?.message || 'Could not create share link.')
    } finally {
      setBusy(false)
    }
  }

  const handleCopy = async () => {
    if (!created?.shareUrl) return
    try {
      await navigator.clipboard.writeText(created.shareUrl)
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
    } catch {
      setError('Copy failed; please select and copy the URL manually.')
    }
  }

  const handleRevoke = async () => {
    if (!created?.id || busy) return
    setBusy(true)
    try {
      await shareApi.revoke(created.id)
      setCreated((prev) => (prev ? { ...prev, status: 'REVOKED' } : null))
    } catch (err) {
      setError(err?.message || 'Unable to revoke share link.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <Modal open={open} title="MAX Share (Read-Only)" onClose={onClose} size="medium">
      {!created ? (
        <form onSubmit={handleCreate} style={{ display: 'grid', gap: 12 }}>
          <p className="muted" style={{ margin: 0 }}>
            Creates an isolated, read-only snapshot using an unguessable 256-bit token. Private memories, API keys, trusted folders, and unrelated conversations are never included.
          </p>

          <label className="field">
            <span className="field-label">Share title</span>
            <input
              type="text"
              maxLength={180}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              required
            />
          </label>

          <div className="settings-inline">
            <label className="field">
              <span className="field-label">Access permission</span>
              <select value={accessMode} onChange={(e) => setAccessMode(e.target.value)}>
                <option value="READ_ONLY_LINK">Anyone with link (read-only)</option>
                <option value="AUTHENTICATED_READ_ONLY">Signed-in MAX users only</option>
              </select>
            </label>

            <label className="field">
              <span className="field-label">Expiration</span>
              <select value={expiresInHours} onChange={(e) => setExpiresInHours(e.target.value)}>
                <option value="24">24 hours</option>
                <option value="168">7 days</option>
                <option value="720">30 days</option>
                <option value="never">Never expires</option>
              </select>
            </label>
          </div>

          {error && <p className="danger-text" role="alert" style={{ margin: 0 }}>{error}</p>}

          <div className="form-actions">
            <button type="button" className="button ghost" onClick={onClose}>Cancel</button>
            <button type="submit" className="button primary" disabled={busy}>
              {busy ? 'Creating link…' : 'Create Share Link'}
            </button>
          </div>
        </form>
      ) : (
        <div style={{ display: 'grid', gap: 12 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <strong>{created.title}</strong>
            <span className="mymate-tag">{created.status}</span>
          </div>

          {created.isLocalOnly && (
            <div className="mymate-status-banner" role="status">
              <ShieldAlert size={14} style={{ flexShrink: 0, marginRight: 6 }} />
              <span>{created.deploymentNotice}</span>
            </div>
          )}

          <div style={{ display: 'flex', gap: 8 }}>
            <input type="text" readOnly value={created.shareUrl || ''} aria-label="Share URL" />
            <button type="button" className="button secondary compact" onClick={handleCopy}>
              {copied ? <Check size={14} /> : <Copy size={14} />}
              <span>{copied ? 'Copied' : 'Copy'}</span>
            </button>
          </div>

          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <button type="button" className="button ghost compact" onClick={() => setPreviewOpen((v) => !v)}>
              {previewOpen ? 'Hide Preview' : 'Preview Snapshot'}
            </button>
            {created.shareUrl && created.status === 'ACTIVE' && (
              <a
                href={created.shareUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="button ghost compact"
                style={{ textDecoration: 'none' }}
              >
                <ExternalLink size={13} />
                <span>Open Page</span>
              </a>
            )}
            {created.status === 'ACTIVE' && (
              <button type="button" className="button danger-outline compact" disabled={busy} onClick={handleRevoke}>
                <Trash2 size={13} />
                <span>Revoke Link</span>
              </button>
            )}
          </div>

          {previewOpen && (
            <pre
              style={{
                maxHeight: 220,
                overflowY: 'auto',
                padding: 10,
                borderRadius: 8,
                background: 'var(--surface-alt)',
                border: '1px solid var(--border)',
                whiteSpace: 'pre-wrap',
                fontSize: '0.8rem',
              }}
            >
              {Array.isArray(created.snapshot?.messages)
                ? created.snapshot.messages.map((m) => `${m.role === 'user' ? 'You' : 'MAX'}: ${m.content}`).join('\n\n')
                : created.snapshot?.content || ''}
            </pre>
          )}

          <div className="form-actions">
            <button type="button" className="button primary" onClick={onClose}>Done</button>
          </div>
        </div>
      )}
    </Modal>
  )
}
