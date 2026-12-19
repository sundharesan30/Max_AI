import { useState } from 'react'
import Modal from '../common/Modal.jsx'
import { Field, FormActions } from '../common/FormControls.jsx'

const empty = { title: '', content: '', category: 'General' }

export default function NoteForm({ note, onSave, onClose }) {
  const [form, setForm] = useState(note ? { ...note } : empty)
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)
  const update = (key, value) => setForm((current) => ({ ...current, [key]: value }))
  const submit = async (event) => {
    event.preventDefault()
    if (!form.title.trim()) return setError('Note title is required.')
    try { setSaving(true); await onSave(form); onClose() } catch (saveError) { setError(saveError.message) } finally { setSaving(false) }
  }
  return (
    <Modal open title={note ? 'Edit note' : 'Capture a note'} onClose={onClose}>
      <form className="form-grid" onSubmit={submit}>
        <Field className="full" label="Title" error={error}>
          <input autoFocus value={form.title} onChange={(event) => { update('title', event.target.value); setError('') }} maxLength={140} placeholder="Give this note a clear title" />
        </Field>
        <Field className="full" label="Note">
          <textarea value={form.content} onChange={(event) => update('content', event.target.value)} rows={8} placeholder="Write down the thought before it disappears…" />
        </Field>
        <Field className="full" label="Category">
          <input value={form.category} onChange={(event) => update('category', event.target.value)} maxLength={60} />
        </Field>
        <div className="full"><FormActions onCancel={onClose} disabled={saving} submitLabel={saving ? 'Saving…' : note ? 'Save changes' : 'Save note'} /></div>
      </form>
    </Modal>
  )
}
