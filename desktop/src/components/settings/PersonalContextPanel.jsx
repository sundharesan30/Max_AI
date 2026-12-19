import { useEffect, useMemo, useState } from 'react'
import ConfirmDialog from '../common/ConfirmDialog.jsx'
import Modal from '../common/Modal.jsx'
import SearchBar from '../common/SearchBar.jsx'
import { memoryApi } from '../../services/memoryApi.js'
import { formatDate } from '../../utils/dateHelpers.js'

const CATEGORIES = [
  { id: 'All', label: 'All' },
  { id: 'PROFILE', label: 'Profile' },
  { id: 'PREFERENCE', label: 'Preference' },
  { id: 'PERSONAL', label: 'Personal' },
  { id: 'WORK', label: 'Work' },
  { id: 'INTEREST', label: 'Interests' },
  { id: 'TOOL', label: 'Tools' },
  { id: 'GOAL', label: 'Goal' },
  { id: 'PROJECT', label: 'Project' },
  { id: 'ROUTINE', label: 'Routine' },
  { id: 'CONTEXT', label: 'Context' },
]

export default function PersonalContextPanel({ memoryEnabled = true, onToggleMemory }) {
  const [memories, setMemories] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [search, setSearch] = useState('')
  const [category, setCategory] = useState('All')
  const [editing, setEditing] = useState(undefined)
  const [deleting, setDeleting] = useState(null)
  const [clearingAll, setClearingAll] = useState(false)
  const [formCategory, setFormCategory] = useState('PREFERENCE')
  const [formContent, setFormContent] = useState('')
  const [formImportance, setFormImportance] = useState(7)
  const [submitting, setSubmitting] = useState(false)
  const [formError, setFormError] = useState('')

  const loadMemories = async () => {
    try {
      setLoading(true)
      setError('')
      const items = await memoryApi.getAll()
      setMemories(Array.isArray(items) ? items : [])
    } catch (loadErr) {
      setError(loadErr?.message || 'Could not load remembered context.')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    void loadMemories()
  }, [])

  const filtered = useMemo(() => memories.filter((item) => {
    const matchCat = category === 'All' || item.category === category
    const matchQuery = !search
      || String(item.content || '').toLowerCase().includes(search.toLowerCase())
      || String(item.category || '').toLowerCase().includes(search.toLowerCase())
    return matchCat && matchQuery
  }), [category, memories, search])

  const openCreateModal = () => {
    setFormCategory('PREFERENCE')
    setFormContent('')
    setFormImportance(7)
    setFormError('')
    setEditing(null)
  }

  const openEditModal = (mem) => {
    setFormCategory(mem.category || 'PREFERENCE')
    setFormContent(mem.content || '')
    setFormImportance(mem.importance || 6)
    setFormError('')
    setEditing(mem)
  }

  const handleSave = async (event) => {
    event.preventDefault()
    if (!formContent.trim()) {
      setFormError('Context detail cannot be empty.')
      return
    }
    try {
      setSubmitting(true)
      setFormError('')
      if (editing) {
        const updated = await memoryApi.update(editing.id, {
          category: formCategory,
          content: formContent.trim(),
          importance: Number(formImportance),
        })
        setMemories((prev) => prev.map((m) => (m.id === updated.id ? updated : m)))
      } else {
        const created = await memoryApi.create({
          category: formCategory,
          content: formContent.trim(),
          importance: Number(formImportance),
        })
        setMemories((prev) => [created, ...prev])
      }
      setEditing(undefined)
    } catch (saveErr) {
      setFormError(saveErr?.message || 'Could not save context item.')
    } finally {
      setSubmitting(false)
    }
  }

  const handleDeleteOne = async () => {
    if (!deleting) return
    try {
      await memoryApi.remove(deleting.id)
      setMemories((prev) => prev.filter((m) => m.id !== deleting.id))
      setDeleting(null)
    } catch (err) {
      setError(err?.message || 'Could not remove memory.')
    }
  }

  const handleClearAll = async () => {
    try {
      await memoryApi.clearAll()
      setMemories([])
      setClearingAll(false)
    } catch (err) {
      setError(err?.message || 'Could not clear remembered context.')
    }
  }

  return (
    <section className="content-card settings-card" aria-label="Personal Context Engine">
      <div className="settings-heading" style={{ justifyContent: 'space-between', flexWrap: 'wrap', gap: 10 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <span className="summary-icon mint">✦</span>
          <div>
            <h2>Personal Context Engine</h2>
            <p>Optional personal preferences, ongoing projects, and work style. Passwords, API keys, and tokens are never stored.</p>
          </div>
        </div>
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
          <button className="button secondary compact" type="button" onClick={openCreateModal}>
            + Add context
          </button>
          {memories.length > 0 && (
            <button className="button danger-outline compact" type="button" onClick={() => setClearingAll(true)}>
              Clear all context
            </button>
          )}
        </div>
      </div>

      <label className="toggle-row">
        <span>
          <strong>Enable personal context engine</strong>
          <small>Allow MAX to inspect and remember user-approved preferences across chats</small>
        </span>
        <input
          type="checkbox"
          checked={memoryEnabled}
          onChange={(event) => onToggleMemory?.(event.target.checked)}
        />
      </label>

      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 10, alignItems: 'center' }}>
        <div style={{ flex: '1 1 220px' }}>
          <SearchBar value={search} onChange={setSearch} placeholder="Search remembered context…" />
        </div>
        <select
          aria-label="Filter personal context category"
          value={category}
          onChange={(e) => setCategory(e.target.value)}
          style={{ width: 'auto', minWidth: 140 }}
        >
          {CATEGORIES.map((cat) => (
            <option key={cat.id} value={cat.id}>{cat.label}</option>
          ))}
        </select>
      </div>

      {error && <p className="danger-text" style={{ marginTop: 8 }}>{error}</p>}

      <div style={{ display: 'grid', gap: 8, marginTop: 12, maxHeight: 290, overflowY: 'auto' }}>
        {loading && <small className="muted">Loading remembered context…</small>}
        {!loading && filtered.length === 0 && (
          <small className="muted">
            {search || category !== 'All'
              ? 'No matching personal context entries.'
              : 'No personal context saved yet. Add preferences here or ask MAX to remember something.'}
          </small>
        )}
        {filtered.map((mem) => (
          <div
            key={mem.id}
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'flex-start',
              gap: 10,
              padding: '8px 10px',
              borderRadius: 8,
              border: '1px solid var(--border)',
              background: 'var(--surface-alt)',
            }}
          >
            <div style={{ minWidth: 0, flex: 1 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 4 }}>
                <span className="mymate-tag">{mem.category}</span>
                {mem.updatedAt && <small className="muted">{formatDate(mem.updatedAt)}</small>}
              </div>
              <div style={{ fontSize: '0.84rem', color: 'var(--text)', wordBreak: 'break-word' }}>{mem.content}</div>
            </div>
            <div style={{ display: 'flex', gap: 4, flexShrink: 0 }}>
              <button className="button ghost compact" type="button" onClick={() => openEditModal(mem)}>
                Edit
              </button>
              <button className="button danger-outline compact" type="button" onClick={() => setDeleting(mem)}>
                Forget
              </button>
            </div>
          </div>
        ))}
      </div>

      <Modal
        open={editing !== undefined}
        title={editing ? 'Correct remembered context' : 'Add personal context'}
        onClose={() => setEditing(undefined)}
      >
        <form className="form-grid" onSubmit={handleSave}>
          <label className="field">
            <span className="field-label">Category</span>
            <select value={formCategory} onChange={(e) => setFormCategory(e.target.value)}>
              {CATEGORIES.filter((c) => c.id !== 'All').map((cat) => (
                <option key={cat.id} value={cat.id}>{cat.label}</option>
              ))}
            </select>
          </label>
          <label className="field">
            <span className="field-label">Priority (1-10)</span>
            <input
              type="number"
              min={1}
              max={10}
              value={formImportance}
              onChange={(e) => setFormImportance(Number(e.target.value) || 5)}
            />
          </label>
          <label className="field full">
            <span className="field-label">Context fact</span>
            <textarea
              rows={3}
              value={formContent}
              onChange={(e) => {
                setFormContent(e.target.value)
                setFormError('')
              }}
              placeholder="e.g. Prefer concise TypeScript solutions and morning meeting summaries."
            />
          </label>
          {formError && <p className="danger-text full">{formError}</p>}
          <div className="form-actions full">
            <button className="button ghost" type="button" onClick={() => setEditing(undefined)}>
              Cancel
            </button>
            <button className="button primary" type="submit" disabled={submitting}>
              {submitting ? 'Saving…' : 'Save context'}
            </button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={Boolean(deleting)}
        title="Forget this context item?"
        message="MAX will permanently delete this remembered preference from PostgreSQL."
        confirmLabel="Forget"
        onCancel={() => setDeleting(null)}
        onConfirm={handleDeleteOne}
      />

      <ConfirmDialog
        open={clearingAll}
        title="Clear all remembered context?"
        message="This removes all stored personal context entries from PostgreSQL. Conversations, projects, and uploaded files are unaffected."
        confirmLabel="Clear all"
        onCancel={() => setClearingAll(false)}
        onConfirm={handleClearAll}
      />
    </section>
  )
}
