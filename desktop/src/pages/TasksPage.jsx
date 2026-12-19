import { useMemo, useState } from 'react'
import ConfirmDialog from '../components/common/ConfirmDialog.jsx'
import EmptyState from '../components/common/EmptyState.jsx'
import PageHeader from '../components/common/PageHeader.jsx'
import SearchBar from '../components/common/SearchBar.jsx'
import TaskForm from '../components/tasks/TaskForm.jsx'
import { useAppData } from '../context/AppDataContext.jsx'
import { formatDate, formatTime, isFutureDate, localDateKey } from '../utils/dateHelpers.js'

const views = ['All', 'Today', 'Upcoming', 'Completed']
const priorityOrder = { High: 0, Medium: 1, Low: 2 }

export default function TasksPage() {
  const { tasks, actions } = useAppData()
  const [view, setView] = useState('All')
  const [search, setSearch] = useState('')
  const [category, setCategory] = useState('All')
  const [priority, setPriority] = useState('All')
  const [sort, setSort] = useState('date')
  const [editing, setEditing] = useState(undefined)
  const [deleting, setDeleting] = useState(null)
  const categories = ['All', ...new Set(tasks.map((task) => task.category))]

  const filtered = useMemo(() => tasks.filter((task) => {
    const query = search.toLowerCase()
    if (query && !`${task.title} ${task.description}`.toLowerCase().includes(query)) return false
    if (category !== 'All' && task.category !== category) return false
    if (priority !== 'All' && task.priority !== priority) return false
    if (view === 'Today' && (task.completed || task.dueDate !== localDateKey())) return false
    if (view === 'Upcoming' && (task.completed || !isFutureDate(task.dueDate))) return false
    if (view === 'Completed' && !task.completed) return false
    if (view === 'All' && task.completed) return false
    return true
  }).sort((a, b) => {
    if (sort === 'priority') return priorityOrder[a.priority] - priorityOrder[b.priority]
    return (a.dueDate || '9999-12-31').localeCompare(b.dueDate || '9999-12-31') || (a.dueTime || '23:59').localeCompare(b.dueTime || '23:59')
  }), [tasks, search, category, priority, view, sort])

  return (
    <>
      <PageHeader eyebrow="Organize" title="Tasks" description="Keep commitments visible and move them forward." action={<button className="button primary" type="button" onClick={() => setEditing(null)}>＋ Add task</button>} />
      <section className="toolbar-card">
        <div className="segmented" aria-label="Task views">
          {views.map((item) => <button key={item} type="button" className={view === item ? 'active' : ''} onClick={() => setView(item)}>{item}</button>)}
        </div>
        <SearchBar value={search} onChange={setSearch} placeholder="Search tasks…" />
        <select aria-label="Filter by category" value={category} onChange={(event) => setCategory(event.target.value)}>{categories.map((item) => <option key={item}>{item}</option>)}</select>
        <select aria-label="Filter by priority" value={priority} onChange={(event) => setPriority(event.target.value)}><option>All</option><option>High</option><option>Medium</option><option>Low</option></select>
        <select aria-label="Sort tasks" value={sort} onChange={(event) => setSort(event.target.value)}><option value="date">Due date</option><option value="priority">Priority</option></select>
      </section>
      <section className="content-card list-card">
        <div className="section-heading"><div><h2>{view} tasks</h2><p>{filtered.length} {filtered.length === 1 ? 'task' : 'tasks'} shown</p></div></div>
        {filtered.length ? <div className="item-list">
          {filtered.map((task) => (
            <article className={`list-item task-item ${task.completed ? 'is-complete' : ''}`} key={task.id}>
              <button className={`check-button ${task.completed ? 'checked' : ''}`} type="button" onClick={() => actions.toggleTask(task.id).catch(() => {})} aria-label={task.completed ? `Restore ${task.title}` : `Complete ${task.title}`}>{task.completed ? '✓' : ''}</button>
              <div className="list-item-body">
                <div className="item-title-row"><h3>{task.title}</h3><span className={`priority ${task.priority.toLowerCase()}`}>{task.priority}</span></div>
                {task.description && <p>{task.description}</p>}
                <div className="meta-row"><span className="category-dot">●</span><span>{task.category}</span>{task.dueDate && <span>□ {formatDate(task.dueDate)}{task.dueTime ? ` · ${formatTime(task.dueTime)}` : ''}</span>}</div>
              </div>
              <div className="row-actions">
                <button className="icon-button" type="button" onClick={() => setEditing(task)} aria-label={`Edit ${task.title}`}>✎</button>
                <button className="icon-button danger-text" type="button" onClick={() => setDeleting(task)} aria-label={`Delete ${task.title}`}>⌫</button>
              </div>
            </article>
          ))}
        </div> : <EmptyState icon="✓" title={search ? 'No matching tasks' : 'Your list is clear'} message={search ? 'Try a different search or filter.' : 'Add a task and take the first small step.'} action={!search && <button className="button secondary" type="button" onClick={() => setEditing(null)}>Add your first task</button>} />}
      </section>
      {editing !== undefined && <TaskForm key={editing?.id || 'new'} open task={editing} onSave={(form) => editing ? actions.updateTask(editing.id, form) : actions.addTask(form)} onClose={() => setEditing(undefined)} />}
      <ConfirmDialog open={Boolean(deleting)} title="Delete this task?" message={deleting ? `“${deleting.title}” will be permanently removed.` : ''} onCancel={() => setDeleting(null)} onConfirm={() => actions.deleteTask(deleting.id).then(() => setDeleting(null)).catch(() => {})} />
    </>
  )
}
