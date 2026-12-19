import { useMemo, useState } from 'react'
import ConfirmDialog from '../components/common/ConfirmDialog.jsx'
import EmptyState from '../components/common/EmptyState.jsx'
import PageHeader from '../components/common/PageHeader.jsx'
import ReminderForm from '../components/reminders/ReminderForm.jsx'
import { useAppData } from '../context/AppDataContext.jsx'
import { testDesktopNotification } from '../services/desktopService.js'
import { formatDate, formatTime, localDateKey } from '../utils/dateHelpers.js'

export default function RemindersPage() {
  const { reminders, settings, actions } = useAppData()
  const [editing, setEditing] = useState(undefined)
  const [deleting, setDeleting] = useState(null)
  const [filter, setFilter] = useState('upcoming')
  const [notice, setNotice] = useState('')
  const visible = useMemo(() => reminders.filter((reminder) => filter === 'all' || (filter === 'enabled' && reminder.enabled) || (filter === 'upcoming' && reminder.enabled && (reminder.date >= localDateKey() || reminder.repeat !== 'none'))).sort((a, b) => `${a.date}T${a.time}`.localeCompare(`${b.date}T${b.time}`)), [reminders, filter])
  const test = async () => {
    const result = await testDesktopNotification()
    setNotice(result.shown ? 'Test notification sent.' : 'Native notifications are available in the Electron desktop app.')
    setTimeout(() => setNotice(''), 3000)
  }
  return (
    <>
      <PageHeader eyebrow="Stay on time" title="Reminders" description="Let MAX hold the time-sensitive details for you." action={<button className="button primary" type="button" onClick={() => setEditing(null)}>＋ New reminder</button>} />
      <section className="notification-banner"><span className="summary-icon crimson">◷</span><div><strong>Desktop notifications</strong><p>{settings.notificationsEnabled ? 'Enabled — reminders will appear through Windows while MAX is running.' : 'Disabled in Settings.'}</p></div><button className="button ghost" type="button" onClick={test}>Send test</button></section>
      {notice && <p className="inline-notice" role="status">{notice}</p>}
      <section className="content-card list-card">
        <div className="section-heading reminder-heading"><div><h2>Your reminders</h2><p>{visible.length} shown</p></div><div className="segmented"><button type="button" className={filter === 'upcoming' ? 'active' : ''} onClick={() => setFilter('upcoming')}>Upcoming</button><button type="button" className={filter === 'enabled' ? 'active' : ''} onClick={() => setFilter('enabled')}>Enabled</button><button type="button" className={filter === 'all' ? 'active' : ''} onClick={() => setFilter('all')}>All</button></div></div>
        {visible.length ? <div className="item-list">{visible.map((reminder) => <article className={`list-item reminder-item ${!reminder.enabled ? 'disabled-item' : ''}`} key={reminder.id}>
          <div className="date-badge"><strong>{new Date(`${reminder.date}T12:00:00`).getDate()}</strong><span>{new Intl.DateTimeFormat(undefined, { month: 'short' }).format(new Date(`${reminder.date}T12:00:00`))}</span></div>
          <div className="list-item-body"><div className="item-title-row"><h3>{reminder.title}</h3>{reminder.repeat !== 'none' && <span className="pill neutral">↻ {reminder.repeat}</span>}</div>{reminder.description && <p>{reminder.description}</p>}<div className="meta-row"><span>◷ {formatTime(reminder.time)}</span><span>{formatDate(reminder.date)}</span></div></div>
          <div className="row-actions"><label className="mini-toggle" title={reminder.enabled ? 'Disable reminder' : 'Enable reminder'}><input type="checkbox" checked={reminder.enabled} onChange={() => actions.toggleReminder(reminder.id).catch(() => {})} /><span /></label><button className="icon-button" type="button" onClick={() => setEditing(reminder)} aria-label={`Edit ${reminder.title}`}>✎</button><button className="icon-button danger-text" type="button" onClick={() => setDeleting(reminder)} aria-label={`Delete ${reminder.title}`}>⌫</button></div>
        </article>)}</div> : <EmptyState icon="◷" title="Nothing is waiting" message="Schedule a reminder and MAX will keep an eye on the time." action={<button className="button secondary" type="button" onClick={() => setEditing(null)}>Set a reminder</button>} />}
      </section>
      {editing !== undefined && <ReminderForm key={editing?.id || 'new'} reminder={editing} defaultTime={settings.defaultReminderTime} onSave={(form) => editing ? actions.updateReminder(editing.id, form) : actions.addReminder(form)} onClose={() => setEditing(undefined)} />}
      <ConfirmDialog open={Boolean(deleting)} title="Delete this reminder?" message={deleting ? `“${deleting.title}” will be cancelled and removed.` : ''} onCancel={() => setDeleting(null)} onConfirm={() => actions.deleteReminder(deleting.id).then(() => setDeleting(null)).catch(() => {})} />
    </>
  )
}
