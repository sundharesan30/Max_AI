import { useCallback, useEffect, useState } from 'react'
import { Check, Copy, Link2, ShieldOff, Trash2 } from 'lucide-react'
import { shareApi } from '../../services/shareApi.js'
import { formatDate } from '../../utils/dateHelpers.js'

export default function ShareManagerPanel() {
  const [shares, setShares] = useState([])
  const [loading, setLoading] = useState(true)
  const [copiedId, setCopiedId] = useState('')
  const [error, setError] = useState('')

  const loadShares = useCallback(async () => {
    setLoading(true)
    setError('')
    try {
      const items = await shareApi.list()
      setShares(Array.isArray(items) ? items : [])
    } catch (err) {
      setError(err?.message || 'Unable to load shared links.')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void loadShares()
  }, [loadShares])

  const handleCopy = async (item) => {
    try {
      await navigator.clipboard.writeText(item.shareUrl || '')
      setCopiedId(item.id)
      setTimeout(() => setCopiedId(''), 1800)
    } catch {
      // Ignore clipboard permission errors
    }
  }

  const handleRevoke = async (id) => {
    try {
      await shareApi.revoke(id)
      await loadShares()
    } catch (err) {
      setError(err?.message || 'Unable to revoke link.')
    }
  }

  const handleDelete = async (id) => {
    try {
      await shareApi.remove(id)
      setShares((prev) => prev.filter((item) => item.id !== id))
    } catch (err) {
      setError(err?.message || 'Unable to delete share.')
    }
  }

  return (
    <section className="content-card settings-card">
      <div className="settings-heading" style={{ justifyContent: 'space-between' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <span className="summary-icon sky"><Link2 size={16} /></span>
          <div>
            <h2>MAX Share Links</h2>
            <p>Manage read-only shared conversations, messages, documents, and project snapshots.</p>
          </div>
        </div>
        <button type="button" className="button ghost compact" onClick={() => void loadShares()}>
          Refresh
        </button>
      </div>

      {error && <p className="danger-text" role="alert">{error}</p>}
      {loading ? (
        <p className="muted">Loading shared links…</p>
      ) : shares.length === 0 ? (
        <p className="settings-note">No shared items yet. Use the Share button inside Chat, Files, or Projects to create a read-only link.</p>
      ) : (
        <div style={{ display: 'grid', gap: 8 }}>
          {shares.map((item) => (
            <div
              key={item.id}
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                gap: 10,
                padding: '10px 12px',
                borderRadius: 8,
                border: '1px solid var(--border)',
                background: 'var(--surface-alt)',
                flexWrap: 'wrap',
              }}
            >
              <div style={{ minWidth: 0, flex: 1 }}>
                <strong>{item.title}</strong>
                <small style={{ display: 'block', color: 'var(--muted)' }}>
                  {item.resourceType} · {item.accessMode === 'AUTHENTICATED_READ_ONLY' ? 'Signed-in only' : 'Read-only link'} · Created {formatDate(item.createdAt)}
                </small>
              </div>
              <div style={{ display: 'flex', gap: 6, alignItems: 'center', flexWrap: 'wrap' }}>
                <span className="mymate-tag">{item.status}</span>
                {item.status === 'ACTIVE' && (
                  <>
                    <button type="button" className="button ghost compact" onClick={() => void handleCopy(item)} title="Copy link">
                      {copiedId === item.id ? <Check size={13} /> : <Copy size={13} />}
                    </button>
                    <button type="button" className="button ghost compact" onClick={() => void handleRevoke(item.id)} title="Revoke access">
                      <ShieldOff size={13} />
                    </button>
                  </>
                )}
                <button type="button" className="button danger-outline compact" onClick={() => void handleDelete(item.id)} title="Delete share record">
                  <Trash2 size={13} />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </section>
  )
}
