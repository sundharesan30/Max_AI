import { useState } from 'react'
import Modal from '../common/Modal.jsx'
import { Field, FormActions } from '../common/FormControls.jsx'

const weekdays = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']

export default function HabitForm({ habit, onSave, onClose }) {
  const [form, setForm] = useState(habit ? { ...habit } : { name: '', frequency: 'daily', selectedDays: [] })
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)
  const toggleDay = (day) => setForm((current) => ({ ...current, selectedDays: current.selectedDays.includes(day) ? current.selectedDays.filter((item) => item !== day) : [...current.selectedDays, day] }))
  const submit = async (event) => {
    event.preventDefault()
    if (!form.name.trim()) return setError('Habit name is required.')
    if (form.frequency === 'selected' && !form.selectedDays.length) return setError('Choose at least one day.')
    try { setSaving(true); await onSave(form); onClose() } catch (saveError) { setError(saveError.message) } finally { setSaving(false) }
  }
  return (
    <Modal open title={habit ? 'Edit habit' : 'Build a new habit'} onClose={onClose}>
      <form className="form-grid" onSubmit={submit}>
        <Field className="full" label="Habit name" error={error}>
          <input autoFocus value={form.name} onChange={(event) => { setForm({ ...form, name: event.target.value }); setError('') }} maxLength={140} placeholder="e.g. Practise Python" />
        </Field>
        <fieldset className="field full"><legend className="field-label">Frequency</legend><div className="option-cards"><label><input type="radio" name="frequency" value="daily" checked={form.frequency === 'daily'} onChange={() => setForm({ ...form, frequency: 'daily' })} /><span><strong>Every day</strong><small>Build a consistent daily rhythm</small></span></label><label><input type="radio" name="frequency" value="selected" checked={form.frequency === 'selected'} onChange={() => setForm({ ...form, frequency: 'selected' })} /><span><strong>Selected days</strong><small>Choose the days that fit</small></span></label></div></fieldset>
        {form.frequency === 'selected' && <fieldset className="field full"><legend className="field-label">Repeat on</legend><div className="weekday-picker">{weekdays.map((day, index) => <button key={day} type="button" className={form.selectedDays.includes(index) ? 'active' : ''} onClick={() => toggleDay(index)}>{day}</button>)}</div></fieldset>}
        <div className="full"><FormActions onCancel={onClose} disabled={saving} submitLabel={saving ? 'Saving…' : habit ? 'Save changes' : 'Create habit'} /></div>
      </form>
    </Modal>
  )
}
