import { useState } from 'react'
import Modal from '../common/Modal.jsx'
import { Field, FormActions } from '../common/FormControls.jsx'

const empty = { title: '', description: '', category: 'General', priority: 'Medium', dueDate: '', dueTime: '' }

export default function TaskForm({ open, task, initialDate = '', onSave, onClose }) {
  const [form, setForm] = useState(() => task ? { ...task } : { ...empty, dueDate: initialDate })
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)
  const update = (key, value) => setForm((current) => ({ ...current, [key]: value }))
  const submit = async (event) => {
    event.preventDefault()
    if (!form.title.trim()) return setError('Task title is required.')
    try {
      setSaving(true)
      await onSave(form)
      onClose()
    } catch (saveError) {
      setError(saveError.message)
    } finally {
      setSaving(false)
    }
  }
  return (
    <Modal open={open} title={task ? 'Edit task' : 'Add a new task'} onClose={onClose}>
      <form onSubmit={submit} className="form-grid">
        <Field label="Task title" error={error} className="full">
          <input autoFocus value={form.title} onChange={(event) => { update('title', event.target.value); setError('') }} maxLength={140} placeholder="What needs to be done?" />
        </Field>
        <Field label="Description" className="full">
          <textarea value={form.description} onChange={(event) => update('description', event.target.value)} rows={3} placeholder="Add helpful details (optional)" />
        </Field>
        <Field label="Category">
          <input value={form.category} onChange={(event) => update('category', event.target.value)} maxLength={60} />
        </Field>
        <Field label="Priority">
          <select value={form.priority} onChange={(event) => update('priority', event.target.value)}>
            <option>Low</option><option>Medium</option><option>High</option>
          </select>
        </Field>
        <Field label="Due date">
          <input type="date" value={form.dueDate} onChange={(event) => update('dueDate', event.target.value)} />
        </Field>
        <Field label="Due time" hint="Optional unless you also create a reminder.">
          <input type="time" value={form.dueTime} onChange={(event) => update('dueTime', event.target.value)} />
        </Field>
        <div className="full"><FormActions onCancel={onClose} disabled={saving} submitLabel={saving ? 'Saving…' : task ? 'Save changes' : 'Add task'} /></div>
      </form>
    </Modal>
  )
}
