import { useCallback, useEffect, useMemo, useState } from 'react'
import ShareDialog from '../components/share/ShareDialog.jsx'
import { projectApi } from '../services/projectApi.js'
import { assistantApi } from '../services/assistantApi.js'
import { useAppData } from '../context/AppDataContext.jsx'
import { executeDesktopAgentStep, pickTrustedFolder } from '../services/desktopService.js'
import { ASSISTANT_FILE_ACCEPT, prepareAssistantAttachment } from '../utils/assistantAttachments.js'

const EMPTY_FORM = {
  name: '',
  description: '',
  context: '',
  folderPath: '',
}

export default function ProjectsPage({ onNavigate, onSelectConversation }) {
  const { projects, settings, actions } = useAppData()
  const [selectedId, setSelectedId] = useState('')
  const [detail, setDetail] = useState(null)
  const [loadingDetail, setLoadingDetail] = useState(false)
  const [filter, setFilter] = useState('ACTIVE')
  const [search, setSearch] = useState('')
  const [showForm, setShowForm] = useState(false)
  const [editingId, setEditingId] = useState('')
  const [form, setForm] = useState(EMPTY_FORM)
  const [newTaskTitle, setNewTaskTitle] = useState('')
  const [statusMessage, setStatusMessage] = useState('')
  const [errorMessage, setErrorMessage] = useState('')
  const [shareTarget, setShareTarget] = useState(null)
  const [busy, setBusy] = useState(false)

  const filteredProjects = useMemo(() => {
    const query = search.trim().toLowerCase()
    return (projects || []).filter((item) => {
      if (filter !== 'ALL' && item.status !== filter) return false
      if (!query) return true
      return (
        item.name?.toLowerCase().includes(query) ||
        item.description?.toLowerCase().includes(query)
      )
    })
  }, [projects, filter, search])

  const loadDetail = useCallback(async (projectId) => {
    if (!projectId) {
      setDetail(null)
      return
    }
    setLoadingDetail(true)
    setErrorMessage('')
    try {
      const data = await projectApi.get(projectId)
      setDetail(data)
    } catch (err) {
      setErrorMessage(err?.message || 'Unable to load project details.')
    } finally {
      setLoadingDetail(false)
    }
  }, [])

  useEffect(() => {
    if (selectedId) {
      loadDetail(selectedId)
    } else if (filteredProjects.length > 0 && !detail) {
      setSelectedId(filteredProjects[0].id)
    }
  }, [selectedId, loadDetail, filteredProjects.length])

  const openCreateForm = () => {
    setEditingId('')
    setForm(EMPTY_FORM)
    setShowForm(true)
    setErrorMessage('')
  }

  const openEditForm = (project) => {
    setEditingId(project.id)
    setForm({
      name: project.name || '',
      description: project.description || '',
      context: project.context || '',
      folderPath: project.folderPath || '',
    })
    setShowForm(true)
    setErrorMessage('')
  }

  const handleChooseFolder = async () => {
    const picked = await pickTrustedFolder()
    if (!picked) return
    setForm((prev) => ({ ...prev, folderPath: picked }))
    const currentTrusted = Array.isArray(settings.trustedFolders) ? settings.trustedFolders : []
    if (!currentTrusted.includes(picked)) {
      actions.updateSettings({ trustedFolders: [...currentTrusted, picked] })
    }
  }

  const handleSaveProject = async (event) => {
    event.preventDefault()
    if (!form.name.trim()) {
      setErrorMessage('Project name is required.')
      return
    }
    setBusy(true)
    setErrorMessage('')
    try {
      const payload = {
        name: form.name.trim(),
        description: form.description.trim() || null,
        context: form.context.trim() || null,
        folderPath: form.folderPath.trim() || null,
      }
      if (editingId) {
        await actions.updateProject(editingId, payload)
        setStatusMessage('Project updated.')
        await loadDetail(editingId)
      } else {
        const created = await actions.addProject(payload)
        setStatusMessage('Project created.')
        if (created?.id) {
          setSelectedId(created.id)
          await loadDetail(created.id)
        }
      }
      setShowForm(false)
      setForm(EMPTY_FORM)
      setEditingId('')
    } catch (err) {
      setErrorMessage(err?.message || 'Unable to save project.')
    } finally {
      setBusy(false)
    }
  }

  const handleToggleArchive = async (project) => {
    const nextStatus = project.status === 'ARCHIVED' ? 'ACTIVE' : 'ARCHIVED'
    setBusy(true)
    try {
      await actions.updateProject(project.id, { status: nextStatus })
      await loadDetail(project.id)
      setStatusMessage(nextStatus === 'ARCHIVED' ? 'Project archived.' : 'Project restored.')
    } catch (err) {
      setErrorMessage(err?.message || 'Unable to update project status.')
    } finally {
      setBusy(false)
    }
  }

  const handleDeleteProject = async (project) => {
    setBusy(true)
    setErrorMessage('')
    try {
      await actions.deleteProject(project.id)
      setDetail(null)
      setSelectedId('')
      setStatusMessage('Project deleted.')
    } catch (err) {
      setErrorMessage(err?.message || 'Unable to delete project.')
    } finally {
      setBusy(false)
    }
  }

  const handleAddProjectTask = async (event) => {
    event.preventDefault()
    if (!detail?.id || !newTaskTitle.trim()) return
    setBusy(true)
    try {
      await actions.addTask({
        title: newTaskTitle.trim(),
        priority: 'MEDIUM',
        projectId: detail.id,
      })
      setNewTaskTitle('')
      await loadDetail(detail.id)
    } catch (err) {
      setErrorMessage(err?.message || 'Unable to add task to project.')
    } finally {
      setBusy(false)
    }
  }

  const handleToggleTask = async (taskId) => {
    await actions.toggleTask(taskId)
    if (detail?.id) {
      await loadDetail(detail.id)
    }
  }

  const handleUploadProjectDoc = async (event) => {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file || !detail?.id) return
    setBusy(true)
    setErrorMessage('')
    try {
      const prepared = await prepareAssistantAttachment(file)
      const uploadPayload = prepared.kind === 'text'
        ? { ...prepared, text: prepared.text || prepared.summary || prepared.name }
        : prepared
      await assistantApi.addDocument(
        uploadPayload,
        { projectId: detail.id },
      )
      setStatusMessage(`Added "${prepared.name}" to project files.`)
      await loadDetail(detail.id)
    } catch (err) {
      setErrorMessage(err?.message || 'Unable to add project document.')
    } finally {
      setBusy(false)
    }
  }

  const handleOpenFolder = async (editor = '') => {
    if (!detail?.folderPath) return
    setErrorMessage('')
    try {
      const trusted = Array.isArray(settings.trustedFolders) ? settings.trustedFolders : []
      await executeDesktopAgentStep(
        { type: 'OPEN_FOLDER', path: detail.folderPath, openInVscode: editor === 'vscode' },
        trusted,
      )
      setStatusMessage(editor === 'vscode' ? 'Opened folder in VS Code.' : 'Opened project folder.')
    } catch (err) {
      setErrorMessage(
        err?.message ||
          'Folder must be in Trusted Folders before opening. Add it in Settings or edit the project folder.',
      )
    }
  }

  return (
    <div className="stack">
      <div className="page-header">
        <div className="page-header-text">
          <p className="eyebrow">Workspaces</p>
          <h1>Projects</h1>
          <p>Organize work, personal initiatives, conversations, files, tasks, and custom context separately.</p>
        </div>
        <div className="page-header-action">
          <button type="button" className="button primary" onClick={openCreateForm}>
            + New Project
          </button>
        </div>
      </div>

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

      {showForm ? (
        <form className="content-card stack" onSubmit={handleSaveProject}>
          <h2>{editingId ? 'Edit Project' : 'Create Project'}</h2>
          <div className="mymate-grid-2">
            <div>
              <label htmlFor="proj-name">Project Name</label>
              <input
                id="proj-name"
                value={form.name}
                onChange={(e) => setForm((p) => ({ ...p, name: e.target.value }))}
                placeholder="e.g., Home Renovation, SaaS Launch, Market Research"
                required
              />
            </div>
            <div>
              <label htmlFor="proj-folder">Local Folder (Optional)</label>
              <div style={{ display: 'flex', gap: 8 }}>
                <input
                  id="proj-folder"
                  value={form.folderPath}
                  onChange={(e) => setForm((p) => ({ ...p, folderPath: e.target.value }))}
                  placeholder="C:\Projects\my-project"
                />
                <button type="button" className="button secondary" onClick={handleChooseFolder}>
                  Browse
                </button>
              </div>
            </div>
          </div>
          <div>
            <label htmlFor="proj-desc">Description</label>
            <input
              id="proj-desc"
              value={form.description}
              onChange={(e) => setForm((p) => ({ ...p, description: e.target.value }))}
              placeholder="Short summary of goals or scope"
            />
          </div>
          <div>
            <label htmlFor="proj-ctx">Project Context & Instructions for MAX</label>
            <textarea
              id="proj-ctx"
              rows={3}
              value={form.context}
              onChange={(e) => setForm((p) => ({ ...p, context: e.target.value }))}
              placeholder="Persistent facts, preferred tools, constraints, or style MAX should keep in mind inside this project."
            />
          </div>
          <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
            <button
              type="button"
              className="button ghost"
              onClick={() => {
                setShowForm(false)
                setEditingId('')
              }}
            >
              Cancel
            </button>
            <button type="submit" className="button primary" disabled={busy}>
              {busy ? 'Saving…' : editingId ? 'Save Changes' : 'Create Project'}
            </button>
          </div>
        </form>
      ) : null}

      <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center' }}>
        <input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search projects…"
          style={{ maxWidth: 280 }}
        />
        <select
          value={filter}
          onChange={(e) => setFilter(e.target.value)}
          style={{ maxWidth: 160 }}
          aria-label="Filter projects"
        >
          <option value="ACTIVE">Active</option>
          <option value="ARCHIVED">Archived</option>
          <option value="ALL">All</option>
        </select>
      </div>

      <div className="settings-layout">
        <div className="mymate-grid-3" style={{ gridColumn: detail ? undefined : '1 / -1' }}>
          {filteredProjects.length === 0 ? (
            <div className="content-card">
              <h3>No projects yet</h3>
              <p className="muted">
                Create a project to keep dedicated chats, files, folders, tasks, and context organized.
              </p>
            </div>
          ) : (
            filteredProjects.map((project) => (
              <div
                key={project.id}
                className="mymate-card"
                style={{
                  borderColor: selectedId === project.id ? 'var(--accent)' : undefined,
                  cursor: 'pointer',
                }}
                onClick={() => setSelectedId(project.id)}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 8 }}>
                  <strong>{project.name}</strong>
                  <span className="mymate-tag">{project.status === 'ARCHIVED' ? 'Archived' : 'Active'}</span>
                </div>
                {project.description ? (
                  <p className="muted" style={{ margin: 0, fontSize: '0.84rem' }}>
                    {project.description}
                  </p>
                ) : null}
                <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                  <span className="mymate-tag">{project.counts?.conversations ?? 0} chats</span>
                  <span className="mymate-tag">{project.counts?.documents ?? 0} files</span>
                  <span className="mymate-tag">
                    {project.completedTasks ?? 0}/{project.totalTasks ?? 0} tasks
                  </span>
                </div>
              </div>
            ))
          )}
        </div>

        {detail ? (
          <div className="content-card stack">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 8 }}>
              <div>
                <h2 style={{ marginBottom: 4 }}>{detail.name}</h2>
                {detail.description ? <p className="muted">{detail.description}</p> : null}
              </div>
              {loadingDetail ? <small>Loading…</small> : null}
            </div>

            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              <button
                type="button"
                className="button primary"
                onClick={() => onNavigate?.('chat', { projectId: detail.id })}
              >
                Start Project Chat
              </button>
              <button type="button" className="button secondary" onClick={() => openEditForm(detail)}>
                Edit
              </button>
              <button
                type="button"
                className="button ghost"
                onClick={() => setShareTarget({
                  resourceType: 'PROJECT_OUTPUT',
                  resourceId: detail.id,
                  title: `${detail.name} — Summary`,
                  content: detail.context || detail.description || `Project summary for ${detail.name}`,
                })}
              >
                Share
              </button>
              <button type="button" className="button ghost" onClick={() => handleToggleArchive(detail)}>
                {detail.status === 'ARCHIVED' ? 'Restore' : 'Archive'}
              </button>
              <button type="button" className="button danger" onClick={() => handleDeleteProject(detail)}>
                Delete
              </button>
            </div>

            {detail.folderPath ? (
              <div style={{ borderTop: '1px solid var(--border)', paddingTop: 10 }}>
                <div className="eyebrow">Local Folder</div>
                <div style={{ fontSize: '0.82rem', wordBreak: 'break-all', marginBottom: 8 }}>
                  {detail.folderPath}
                </div>
                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                  <button type="button" className="button secondary" onClick={() => handleOpenFolder('')}>
                    Open Folder
                  </button>
                  <button type="button" className="button secondary" onClick={() => handleOpenFolder('vscode')}>
                    Open in VS Code
                  </button>
                </div>
              </div>
            ) : null}

            {detail.context ? (
              <div style={{ borderTop: '1px solid var(--border)', paddingTop: 10 }}>
                <div className="eyebrow">Project Context</div>
                <p style={{ fontSize: '0.84rem', margin: 0, whiteSpace: 'pre-wrap' }}>{detail.context}</p>
              </div>
            ) : null}

            <div style={{ borderTop: '1px solid var(--border)', paddingTop: 10 }}>
              <div className="eyebrow">
                Tasks ({detail.completedTasks}/{detail.totalTasks} · {detail.progress}%)
              </div>
              <form onSubmit={handleAddProjectTask} style={{ display: 'flex', gap: 6, marginBottom: 8 }}>
                <input
                  value={newTaskTitle}
                  onChange={(e) => setNewTaskTitle(e.target.value)}
                  placeholder="Add a project task…"
                />
                <button type="submit" className="button secondary" disabled={busy}>
                  Add
                </button>
              </form>
              {(detail.tasks || []).length === 0 ? (
                <small>No tasks linked to this project.</small>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                  {detail.tasks.map((task) => (
                    <label key={task.id} style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: '0.84rem' }}>
                      <input
                        type="checkbox"
                        checked={Boolean(task.completed)}
                        onChange={() => handleToggleTask(task.id)}
                        style={{ width: 'auto' }}
                      />
                      <span style={{ textDecoration: task.completed ? 'line-through' : 'none' }}>
                        {task.title}
                      </span>
                    </label>
                  ))}
                </div>
              )}
            </div>

            <div style={{ borderTop: '1px solid var(--border)', paddingTop: 10 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
                <div className="eyebrow" style={{ margin: 0 }}>Project Files</div>
                <label className="button secondary" style={{ minHeight: 30, padding: '4px 10px', cursor: 'pointer' }}>
                  + Upload File
                  <input
                    type="file"
                    accept={ASSISTANT_FILE_ACCEPT}
                    onChange={handleUploadProjectDoc}
                    style={{ display: 'none' }}
                  />
                </label>
              </div>
              {(detail.documents || []).length === 0 ? (
                <small>No files uploaded to this project yet.</small>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                  {detail.documents.map((doc) => (
                    <div
                      key={doc.id}
                      style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        gap: 8,
                        fontSize: '0.82rem',
                      }}
                    >
                      <span>{doc.name}</span>
                      <button
                        type="button"
                        className="button ghost"
                        style={{ minHeight: 28, padding: '2px 8px' }}
                        onClick={() => onNavigate?.('chat', { projectId: detail.id, documentIds: [doc.id] })}
                      >
                        Ask AI
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div style={{ borderTop: '1px solid var(--border)', paddingTop: 10 }}>
              <div className="eyebrow">Recent Project Chats</div>
              {(detail.conversations || []).length === 0 ? (
                <small>No conversations yet in this project.</small>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                  {detail.conversations.map((conv) => (
                    <button
                      key={conv.id}
                      type="button"
                      className="button ghost"
                      style={{ justifyContent: 'space-between', width: '100%' }}
                      onClick={() => {
                        if (onSelectConversation) {
                          onSelectConversation(conv.id, detail.id)
                        } else {
                          onNavigate?.('chat', { conversationId: conv.id, projectId: detail.id })
                        }
                      }}
                    >
                      <span>{conv.title || 'Untitled conversation'}</span>
                      <small>{conv._count?.messages ?? 0} msgs</small>
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>
        ) : null}
      </div>
      <ShareDialog open={Boolean(shareTarget)} target={shareTarget} onClose={() => setShareTarget(null)} />
    </div>
  )
}
