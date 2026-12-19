import { useState } from 'react'
import Modal from '../common/Modal.jsx'
import { Field } from '../common/FormControls.jsx'
import { formatTime, localDateKey } from '../../utils/dateHelpers.js'

export default function DailyPlanDialog({ blocks: initialBlocks, onSave, onClose }) {
  const [blocks, setBlocks] = useState(initialBlocks)
  const update = (id, patch) => setBlocks((items) => items.map((item) => item.id === id ? { ...item, ...patch } : item))
  return <Modal open title="Your editable daily plan" onClose={onClose} size="large">
    <p className="muted plan-intro">Review the proposed order, adjust times, or remove blocks. Nothing is saved until you confirm.</p>
    {blocks.length ? <div className="plan-editor">{blocks.map((block) => <article key={block.id} className={`plan-block ${block.type}`}><span className="plan-type-icon">{block.type === 'task' ? '✓' : block.type === 'reminder' ? '◷' : '☕'}</span><div><small>{block.type}</small><input aria-label="Plan item title" value={block.title} onChange={(event) => update(block.id, { title: event.target.value })} /></div><Field label="Start"><input type="time" value={block.start} onChange={(event) => update(block.id, { start: event.target.value })} /></Field>{block.type !== 'reminder' && <Field label="End"><input type="time" value={block.end} onChange={(event) => update(block.id, { end: event.target.value })} /></Field>}<button className="icon-button danger-text" type="button" onClick={() => setBlocks((items) => items.filter((item) => item.id !== block.id))} aria-label={`Remove ${block.title}`}>×</button></article>)}</div> : <div className="empty-plan"><span>☀</span><strong>Your day is open</strong><p>Add tasks or reminders for today, then ask MAX to plan again.</p></div>}
    <div className="form-actions"><button className="button ghost" type="button" onClick={onClose}>Cancel</button><button className="button primary" type="button" onClick={() => { onSave(localDateKey(), blocks); onClose() }}>Confirm and save plan</button></div>
  </Modal>
}
