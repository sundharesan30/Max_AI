import { useCallback, useEffect, useMemo, useState } from 'react'
import CreateDeliverablePanel from '../components/artifacts/CreateDeliverablePanel.jsx'
import ShareDialog from '../components/share/ShareDialog.jsx'
import { assistantApi } from '../services/assistantApi.js'
import { useAppData } from '../context/AppDataContext.jsx'
import { ASSISTANT_FILE_ACCEPT, prepareAssistantAttachment } from '../utils/assistantAttachments.js'

function formatBytes(bytes) {
  const num = Number(bytes) || 0
  if (num < 1024) return `${num} B`
  if (num < 1024 * 1024) return `${(num / 1024).toFixed(1)} KB`
  return `${(num / (1024 * 1024)).toFixed(1)} MB`
}

export default function FilesPage({ onNavigate }) {
  const { projects } = useAppData()
  const [workspaceTab, setWorkspaceTab] = useState('library')
  const [shareTarget, setShareTarget] = useState(null)
  const [documents, setDocuments] = useState([])
  const [loading, setLoading] = useState(true)
  const [projectFilter, setProjectFilter] = useState('')
  const [search, setSearch] = useState('')
  const [selectedIds, setSelectedIds] = useState([])
  const [promptText, setPromptText] = useState('')
  const [analysisResult, setAnalysisResult] = useState(null)
  const [busy, setBusy] = useState(false)
  const [errorMessage, setErrorMessage] = useState('')
  const [statusMessage, setStatusMessage] = useState('')

  const projectMap = useMemo(() => {
    const map = new Map()
    ;(projects || []).forEach((p) => map.set(p.id, p.name))
    return map
  }, [projects])

  const loadDocuments = useCallback(async () => {
    setLoading(true)
    setErrorMessage('')
    try {
      const list = await assistantApi.documents(projectFilter || null)
      setDocuments(Array.isArray(list) ? list : [])
    } catch (err) {
      setErrorMessage(err?.message || 'Unable to load files from server.')
    } finally {
      setLoading(false)
    }
  }, [projectFilter])

  useEffect(() => {
    loadDocuments()
  }, [loadDocuments])

  const filteredDocs = useMemo(() => {
    const q = search.trim().toLowerCase()
    if (!q) return documents
    return documents.filter((doc) => doc.name?.toLowerCase().includes(q) || doc.mimeType?.toLowerCase().includes(q))
  }, [documents, search])

  const toggleSelect = (docId) => {
    setSelectedIds((prev) => (prev.includes(docId) ? prev.filter((id) => id !== docId) : [...prev, docId]))
  }

  const handleUploadFiles = async (event) => {
    const files = [...(event.target.files || [])]
    event.target.value = ''
    if (!files.length) return
    setBusy(true)
    setErrorMessage('')
    setStatusMessage('')
    try {
      let uploaded = 0
      for (const file of files) {
        const prepared = await prepareAssistantAttachment(file)
        const uploadPayload = prepared.kind === 'text'
          ? { ...prepared, text: prepared.text || prepared.summary || prepared.name }
          : prepared
        await assistantApi.addDocument(
          uploadPayload,
          { projectId: projectFilter || null },
        )
        uploaded += 1
      }
      setStatusMessage(`Uploaded and indexed ${uploaded} file${uploaded === 1 ? '' : 's'}.`)
      await loadDocuments()
    } catch (err) {
      setErrorMessage(err?.message || 'Unable to upload file.')
    } finally {
      setBusy(false)
    }
  }

  const handleAssignProject = async (docId, projectId) => {
    setErrorMessage('')
    try {
      await assistantApi.assignDocumentProject(docId, projectId || null)
      setStatusMessage('Updated file project assignment.')
      await loadDocuments()
    } catch (err) {
      setErrorMessage(err?.message || 'Unable to assign file to project.')
    }
  }

  const handleDeleteDoc = async (docId) => {
    setBusy(true)
    setErrorMessage('')
    try {
      await assistantApi.removeDocument(docId)
      setSelectedIds((prev) => prev.filter((id) => id !== docId))
      setStatusMessage('File deleted from knowledge index.')
      await loadDocuments()
    } catch (err) {
      setErrorMessage(err?.message || 'Unable to delete file.')
    } finally {
      setBusy(false)
    }
  }

  const handleAnalyze = async (mode) => {
    if (!selectedIds.length) {
      setErrorMessage('Select at least one file first.')
      return
    }
    if (mode === 'compare' && selectedIds.length < 2) {
      setErrorMessage('Select at least two files to compare.')
      return
    }
    setBusy(true)
    setErrorMessage('')
    setAnalysisResult(null)
    try {
      const result = await assistantApi.analyzeDocuments(selectedIds, mode, promptText.trim())
      setAnalysisResult(result)
    } catch (err) {
      setErrorMessage(err?.message || 'Unable to analyze selected files.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="stack">
      <div className="page-header">
        <div className="page-header-text">
          <p className="eyebrow">Document Intelligence</p>
          <h1>Files & Documents</h1>
          <p>
            Upload PDF, DOCX, PPTX, XLSX, CSV, TXT, code, or image files for Q&amp;A, comparison, and reports with source citations.
          </p>
        </div>
        <div className="page-header-action" style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <button
            type="button"
            className={`button compact ${workspaceTab === 'library' ? 'secondary' : 'ghost'}`}
            onClick={() => setWorkspaceTab('library')}
          >
            Library ({documents.length})
          </button>
          <button
            type="button"
            className={`button compact ${workspaceTab === 'create' ? 'primary' : 'secondary'}`}
            onClick={() => setWorkspaceTab('create')}
          >
            + Create Deliverable
          </button>
          <label className="button primary compact" style={{ cursor: 'pointer' }}>
            + Upload Files
            <input
              type="file"
              multiple
              accept={ASSISTANT_FILE_ACCEPT}
              onChange={handleUploadFiles}
              disabled={busy}
              style={{ display: 'none' }}
            />
          </label>
        </div>
      </div>

      {workspaceTab === 'create' ? (
        <CreateDeliverablePanel
          onShareArtifact={(item) => setShareTarget({
            resourceType: 'DOCUMENT',
            title: item.title,
            content: item.content,
            metadata: item.metadata,
          })}
        />
      ) : (
        <>

      {errorMessage ? (
        <div className="content-card danger-text" role="alert">
          {errorMessage}
        </div>
      ) : null}
      {statusMessage ? (
        <div className="content-card muted" role="status">
          {statusMessage}
        </div>
      ) : null}

      <div className="content-card" style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center' }}>
        <input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Filter files by name or type…"
          style={{ maxWidth: 260 }}
        />
        <select
          value={projectFilter}
          onChange={(e) => setProjectFilter(e.target.value)}
          style={{ maxWidth: 220 }}
          aria-label="Filter by project"
        >
          <option value="">All Projects</option>
          {(projects || []).map((project) => (
            <option key={project.id} value={project.id}>
              {project.name}
            </option>
          ))}
        </select>
        <input
          value={promptText}
          onChange={(e) => setPromptText(e.target.value)}
          placeholder="Optional focus (e.g., pricing differences, risks, executive summary)…"
          style={{ flex: 1, minWidth: 220 }}
        />
        <button
          type="button"
          className="button secondary"
          disabled={busy || selectedIds.length < 2}
          onClick={() => handleAnalyze('compare')}
        >
          Compare Selected ({selectedIds.length})
        </button>
        <button
          type="button"
          className="button primary"
          disabled={busy || selectedIds.length < 1}
          onClick={() => handleAnalyze('report')}
        >
          Generate Report ({selectedIds.length})
        </button>
        {selectedIds.length > 0 ? (
          <button
            type="button"
            className="button secondary"
            onClick={() => onNavigate?.('chat', { documentIds: selectedIds })}
          >
            Ask AI About Selected
          </button>
        ) : null}
      </div>

      {analysisResult ? (
        <div className="content-card stack">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
            <h2>{analysisResult.mode === 'compare' ? 'Comparison Output' : 'Generated Report'}</h2>
            <button type="button" className="button ghost" onClick={() => setAnalysisResult(null)}>
              Close
            </button>
          </div>
          <div style={{ whiteSpace: 'pre-wrap', lineHeight: 1.6, fontSize: '0.9rem' }}>
            {analysisResult.report}
          </div>
          {(analysisResult.sources || []).length > 0 ? (
            <div style={{ borderTop: '1px solid var(--border)', paddingTop: 10 }}>
              <div className="eyebrow">Cited Sources</div>
              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                {analysisResult.sources.map((src, idx) => (
                  <span key={`${src.id || idx}-${src.location || idx}`} className="mymate-tag">
                    {src.name} ({src.location || 'excerpt'})
                  </span>
                ))}
              </div>
            </div>
          ) : null}
        </div>
      ) : null}

      {loading ? (
        <div className="content-card muted">Loading files…</div>
      ) : filteredDocs.length === 0 ? (
        <div className="content-card">
          <h3>No files indexed yet</h3>
          <p className="muted">
            Upload documents (PDF, DOCX, PPTX, XLSX, CSV, TXT, code, or images) to inspect, compare, summarize, or chat with them.
          </p>
        </div>
      ) : (
        <div className="mymate-grid-3">
          {filteredDocs.map((doc) => {
            const isSelected = selectedIds.includes(doc.id)
            return (
              <div
                key={doc.id}
                className="mymate-card"
                style={{ borderColor: isSelected ? 'var(--accent)' : undefined }}
              >
                <div style={{ display: 'flex', alignItems: 'flex-start', gap: 8 }}>
                  <input
                    type="checkbox"
                    checked={isSelected}
                    onChange={() => toggleSelect(doc.id)}
                    aria-label={`Select ${doc.name}`}
                    style={{ width: 'auto', marginTop: 4 }}
                  />
                  <div style={{ minWidth: 0, flex: 1 }}>
                    <strong style={{ wordBreak: 'break-word' }}>{doc.name}</strong>
                    <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 6 }}>
                      <span className="mymate-tag">{formatBytes(doc.byteSize)}</span>
                      <span className="mymate-tag">{doc.chunkCount ?? 0} chunks</span>
                      {doc.projectId && projectMap.has(doc.projectId) ? (
                        <span className="mymate-tag">{projectMap.get(doc.projectId)}</span>
                      ) : null}
                    </div>
                  </div>
                </div>

                <div>
                  <label htmlFor={`proj-assign-${doc.id}`} className="eyebrow">
                    Project
                  </label>
                  <select
                    id={`proj-assign-${doc.id}`}
                    value={doc.projectId || ''}
                    onChange={(e) => handleAssignProject(doc.id, e.target.value)}
                  >
                    <option value="">Unassigned</option>
                    {(projects || []).map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div style={{ display: 'flex', gap: 8, justifyContent: 'space-between', marginTop: 'auto', flexWrap: 'wrap' }}>
                  <button
                    type="button"
                    className="button secondary"
                    onClick={() => onNavigate?.('chat', { documentIds: [doc.id], projectId: doc.projectId || null })}
                  >
                    Ask AI about file
                  </button>
                  <button
                    type="button"
                    className="button ghost"
                    onClick={() => setShareTarget({ resourceType: 'DOCUMENT', resourceId: doc.id, title: doc.name })}
                  >
                    Share
                  </button>
                  <button
                    type="button"
                    className="button danger"
                    onClick={() => handleDeleteDoc(doc.id)}
                    disabled={busy}
                  >
                    Delete
                  </button>
                </div>
              </div>
            )
          })}
        </div>
      )}
        </>
      )}
      <ShareDialog open={Boolean(shareTarget)} target={shareTarget} onClose={() => setShareTarget(null)} />
    </div>
  )
}
