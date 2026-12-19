import { useState } from 'react'
import { CheckCircle2, Download, FilePlus2, Share2 } from 'lucide-react'
import { useAppData } from '../../context/AppDataContext.jsx'
import { artifactApi } from '../../services/artifactApi.js'
import { saveGeneratedArtifact } from '../../services/desktopService.js'

const DELIVERABLE_OPTIONS = [
  { kind: 'resume', label: 'Professional Resume', defaultFormat: 'pdf' },
  { kind: 'cover_letter', label: 'Cover Letter', defaultFormat: 'docx' },
  { kind: 'report', label: 'Report / Brief', defaultFormat: 'pdf' },
  { kind: 'presentation', label: 'Presentation Deck', defaultFormat: 'pptx' },
  { kind: 'spreadsheet', label: 'Spreadsheet', defaultFormat: 'xlsx' },
  { kind: 'csv', label: 'CSV Data Table', defaultFormat: 'csv' },
  { kind: 'business_plan', label: 'Business Plan', defaultFormat: 'docx' },
  { kind: 'proposal', label: 'Project Proposal', defaultFormat: 'pdf' },
  { kind: 'documentation', label: 'Technical Documentation', defaultFormat: 'md' },
  { kind: 'website', label: 'Website / Landing Page', defaultFormat: 'html' },
  { kind: 'app', label: 'Single-File Web App', defaultFormat: 'html' },
  { kind: 'code', label: 'Code Deliverable', defaultFormat: 'md' },
]

const FORMAT_OPTIONS = [
  { id: 'pdf', label: 'PDF (.pdf)' },
  { id: 'docx', label: 'Word Document (.docx)' },
  { id: 'pptx', label: 'PowerPoint (.pptx)' },
  { id: 'xlsx', label: 'Excel (.xlsx)' },
  { id: 'csv', label: 'CSV (.csv)' },
  { id: 'html', label: 'HTML Webpage / App (.html)' },
  { id: 'md', label: 'Markdown (.md)' },
  { id: 'txt', label: 'Plain Text (.txt)' },
]

export default function CreateDeliverablePanel({ onShareArtifact = null }) {
  const { settings } = useAppData()
  const [kind, setKind] = useState('report')
  const [format, setFormat] = useState('pdf')
  const [title, setTitle] = useState('')
  const [prompt, setPrompt] = useState('')
  const [csvInput, setCsvInput] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [artifact, setArtifact] = useState(null)
  const [savedPath, setSavedPath] = useState('')

  const handleKindChange = (nextKind) => {
    setKind(nextKind)
    const preset = DELIVERABLE_OPTIONS.find((item) => item.kind === nextKind)
    if (preset) setFormat(preset.defaultFormat)
  }

  const handleGenerate = async (event) => {
    event.preventDefault()
    if (!title.trim()) {
      setError('Enter a deliverable title first.')
      return
    }
    setBusy(true)
    setError('')
    setSavedPath('')
    try {
      const payload = { kind, format, title: title.trim(), prompt: prompt.trim() }
      if (['xlsx', 'csv', 'spreadsheet'].includes(format) || kind === 'spreadsheet' || kind === 'csv') {
        if (csvInput.trim()) {
          payload.tableRows = csvInput
            .split(/\r?\n/)
            .map((line) => line.split(',').map((cell) => cell.trim()))
            .filter((row) => row.some(Boolean))
        }
      }
      const created = await artifactApi.generate(payload)
      setArtifact(created)
    } catch (err) {
      setError(err?.message || 'Could not generate deliverable.')
    } finally {
      setBusy(false)
    }
  }

  const handleSave = async () => {
    if (!artifact) return
    setError('')
    try {
      const saved = await saveGeneratedArtifact({
        filename: artifact.filename,
        base64: artifact.base64,
        mimeType: artifact.mimeType,
        trustedFolders: settings?.trustedFolders || [],
      })
      if (saved?.saved) {
        setSavedPath(saved.path)
      }
    } catch (err) {
      setError(err?.message || 'Failed to save deliverable to disk.')
    }
  }

  return (
    <div style={{ display: 'grid', gap: 16 }}>
      <form className="content-card" onSubmit={handleGenerate} style={{ display: 'grid', gap: 12 }}>
        <div className="settings-heading">
          <span className="summary-icon sky"><FilePlus2 size={16} /></span>
          <div>
            <h2>Create Anything Workspace</h2>
            <p>Generate verified PDF, DOCX, PPTX, XLSX, CSV, HTML web apps, resumes, plans, and documentation.</p>
          </div>
        </div>

        <div className="settings-inline">
          <label className="field">
            <span className="field-label">Deliverable type</span>
            <select value={kind} onChange={(e) => handleKindChange(e.target.value)}>
              {DELIVERABLE_OPTIONS.map((opt) => (
                <option key={opt.kind} value={opt.kind}>{opt.label}</option>
              ))}
            </select>
          </label>
          <label className="field">
            <span className="field-label">Output format</span>
            <select value={format} onChange={(e) => setFormat(e.target.value)}>
              {FORMAT_OPTIONS.map((opt) => (
                <option key={opt.id} value={opt.id}>{opt.label}</option>
              ))}
            </select>
          </label>
        </div>

        <label className="field">
          <span className="field-label">Title</span>
          <input
            type="text"
            maxLength={160}
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="e.g. Senior Backend Engineer Resume, Q1 Launch Deck, Budget Tracker"
            required
          />
        </label>

        <label className="field">
          <span className="field-label">Details, sections, or requirements (- bullets supported)</span>
          <textarea
            rows={5}
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            placeholder="Include key facts, bullet highlights, summary text, or specs…"
          />
        </label>

        {(['xlsx', 'csv'].includes(format) || ['spreadsheet', 'csv'].includes(kind)) && (
          <label className="field">
            <span className="field-label">Optional comma-separated rows (header first)</span>
            <textarea
              rows={4}
              value={csvInput}
              onChange={(e) => setCsvInput(e.target.value)}
              placeholder={'Item, Owner, Target Date, Status\nBackend API, Sundhar, 2026-12-20, Active'}
            />
          </label>
        )}

        {error && <p className="danger-text" role="alert" style={{ margin: 0 }}>{error}</p>}

        <div>
          <button type="submit" className="button primary" disabled={busy}>
            {busy ? 'Generating & verifying…' : 'Generate Deliverable'}
          </button>
        </div>
      </form>

      {artifact && (
        <section className="content-card" style={{ display: 'grid', gap: 12 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
            <div>
              <strong>{artifact.filename}</strong>
              <div style={{ display: 'flex', gap: 8, marginTop: 4, flexWrap: 'wrap' }}>
                <span className="mymate-tag"><CheckCircle2 size={12} style={{ marginRight: 4 }} />Verified {artifact.format.toUpperCase()}</span>
                <span className="mymate-tag">{artifact.sizeBytes} bytes</span>
              </div>
            </div>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              <button type="button" className="button primary compact" onClick={handleSave}>
                <Download size={14} />
                <span>Save to Computer</span>
              </button>
              {typeof onShareArtifact === 'function' && (
                <button
                  type="button"
                  className="button secondary compact"
                  onClick={() => onShareArtifact({
                    title: artifact.title || artifact.filename,
                    type: 'DOCUMENT',
                    content: artifact.previewText || '',
                    metadata: { filename: artifact.filename, format: artifact.format, sizeBytes: artifact.sizeBytes },
                  })}
                >
                  <Share2 size={14} />
                  <span>Share</span>
                </button>
              )}
            </div>
          </div>

          {savedPath && (
            <p className="settings-note" role="status" style={{ color: 'var(--accent)' }}>
              Verified &amp; saved on disk at: <strong>{savedPath}</strong>
            </p>
          )}

          <div>
            <div className="eyebrow">Content Preview</div>
            <pre
              style={{
                marginTop: 6,
                padding: 12,
                borderRadius: 8,
                background: 'var(--surface-alt)',
                border: '1px solid var(--border)',
                whiteSpace: 'pre-wrap',
                fontSize: '0.82rem',
                maxHeight: 280,
                overflowY: 'auto',
              }}
            >
              {artifact.previewText}
            </pre>
          </div>
        </section>
      )}
    </div>
  )
}
