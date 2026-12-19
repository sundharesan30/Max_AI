import { useState } from 'react'
import Modal from '../common/Modal.jsx'
import { Field, FormActions } from '../common/FormControls.jsx'
import { localDateKey } from '../../utils/dateHelpers.js'

export default function ReminderForm({ reminder, initialDate = '', defaultTime = '09:00', onSave, onClose }) {
  const [form, setForm] = useState(reminder ? { ...reminder } : { title: '', description: '', date: initialDate || localDateKey(), time: defaultTime, repeat: 'none', enabled: true })
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)
  const update = (key, value) => setForm((current) => ({ ...current, [key]: value }))
  const submit = async (event) => {
    event.preventDefault()
    if (!form.title.trim()) return setError('Reminder title is required.')
    if (!form.date || !form.time) return setError('Choose a date and time.')
    try { setSaving(true); await onSave(form); onClose() } catch (saveError) { setError(saveError.message) } finally { setSaving(false) }
  }
  return (
    <Modal open title={reminder ? 'Edit reminder' : 'Set a reminder'} onClose={onClose}>
      <form className="form-grid" onSubmit={submit}>
        <Field className="full" label="Reminder title" error={error}><input autoFocus value={form.title} onChange={(event) => { update('title', event.target.value); setError('') }} maxLength={140} placeholder="What should MAX remind you about?" /></Field>
        <Field className="full" label="Description"><textarea value={form.description} onChange={(event) => update('description', event.target.value)} rows={3} placeholder="Optional details" maxLength={500} /></Field>
        <Field label="Date"><input type="date" value={form.date} onChange={(event) => update('date', event.target.value)} /></Field>
        <Field label="Time"><input type="time" value={form.time} onChange={(event) => update('time', event.target.value)} /></Field>
        <Field className="full" label="Repeat"><select value={form.repeat} onChange={(event) => update('repeat', event.target.value)}><option value="none">Does not repeat</option><option value="daily">Every day</option><option value="weekly">Every week</option><option value="monthly">Every month</option></select></Field>
        <label className="toggle-row full"><span><strong>Reminder enabled</strong><small>Schedule a native desktop notification</small></span><input type="checkbox" checked={form.enabled} onChange={(event) => update('enabled', event.target.checked)} /></label>
        <div className="full"><FormActions onCancel={onClose} disabled={saving} submitLabel={saving ? 'Saving…' : reminder ? 'Save reminder' : 'Schedule reminder'} /></div>
      </form>
    </Modal>
  )
}
