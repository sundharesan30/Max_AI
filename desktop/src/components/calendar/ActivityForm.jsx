import { useState } from 'react'
import Modal from '../common/Modal.jsx'
import { Field, FormActions } from '../common/FormControls.jsx'

export default function ActivityForm({ initialDate, onSave, onClose }) {
  const [form, setForm] = useState({ title: '', date: initialDate, time: '', details: '' })
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)
  const update = (key, value) => setForm((current) => ({ ...current, [key]: value }))
  const submit = async (event) => {
    event.preventDefault()
    if (!form.title.trim()) return setError('Activity title is required.')
    setSaving(true)
    setError('')
    try {
      await onSave(form)
      onClose()
    } catch (err) {
      setError(err?.message || 'Could not save activity.')
    } finally {
      setSaving(false)
    }
  }
  return <Modal open title="Add personal activity" onClose={onClose}><form className="form-grid" onSubmit={submit}><Field className="full" label="Activity" error={error}><input autoFocus value={form.title} onChange={(event) => { update('title', event.target.value); setError('') }} placeholder="e.g. Deep work session" /></Field><Field label="Date"><input type="date" value={form.date} onChange={(event) => update('date', event.target.value)} /></Field><Field label="Time"><input type="time" value={form.time} onChange={(event) => update('time', event.target.value)} /></Field><Field className="full" label="Details"><textarea rows={3} value={form.details} onChange={(event) => update('details', event.target.value)} /></Field><div className="full"><FormActions onCancel={onClose} submitLabel={saving ? 'Saving…' : 'Add activity'} disabled={saving} /></div></form></Modal>
}
