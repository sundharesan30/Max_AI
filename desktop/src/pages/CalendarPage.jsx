import { useMemo, useState } from 'react'
import ActivityForm from '../components/calendar/ActivityForm.jsx'
import EmptyState from '../components/common/EmptyState.jsx'
import PageHeader from '../components/common/PageHeader.jsx'
import { useAppData } from '../context/AppDataContext.jsx'
import { daysForMonth, formatDate, formatTime, localDateKey } from '../utils/dateHelpers.js'

const weekdays = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']

export default function CalendarPage() {
  const { tasks, reminders, habits, activities, actions } = useAppData()
  const today = localDateKey()
  const [visibleMonth, setVisibleMonth] = useState(() => { const now = new Date(); return new Date(now.getFullYear(), now.getMonth(), 1) })
  const [selected, setSelected] = useState(today)
  const [addingActivity, setAddingActivity] = useState(false)
  const cells = useMemo(() => daysForMonth(visibleMonth.getFullYear(), visibleMonth.getMonth()), [visibleMonth])
  const eventsFor = (date) => [
    ...tasks.filter((item) => item.dueDate === date).map((item) => ({ ...item, kind: 'task' })),
    ...reminders.filter((item) => item.date === date).map((item) => ({ ...item, kind: 'reminder' })),
    ...habits.filter((item) => item.completedDates.includes(date)).map((item) => ({ ...item, title: item.name, kind: 'habit' })),
    ...activities.filter((item) => item.date === date).map((item) => ({ ...item, kind: 'activity' })),
  ]
  const selectedEvents = eventsFor(selected)
  const move = (amount) => setVisibleMonth((current) => new Date(current.getFullYear(), current.getMonth() + amount, 1))
  return (
    <>
      <PageHeader eyebrow="See the shape of your month" title="Calendar" description="Tasks, reminders, habits, and personal activities together." action={<button className="button primary" type="button" onClick={() => setAddingActivity(true)}>＋ Add activity</button>} />
      <div className="calendar-layout">
        <section className="content-card calendar-card">
          <div className="calendar-nav"><button className="icon-button" type="button" onClick={() => move(-1)} aria-label="Previous month">‹</button><h2>{new Intl.DateTimeFormat(undefined, { month: 'long', year: 'numeric' }).format(visibleMonth)}</h2><div><button className="button ghost compact" type="button" onClick={() => { const now = new Date(); setVisibleMonth(new Date(now.getFullYear(), now.getMonth(), 1)); setSelected(today) }}>Today</button><button className="icon-button" type="button" onClick={() => move(1)} aria-label="Next month">›</button></div></div>
          <div className="calendar-grid weekdays">{weekdays.map((day) => <span key={day}>{day}</span>)}</div>
          <div className="calendar-grid days">{cells.map((date, index) => {
            if (!date) return <span className="calendar-cell blank" key={`blank-${index}`} />
            const key = localDateKey(date); const events = eventsFor(key)
            return <button type="button" key={key} className={`calendar-cell ${key === today ? 'today' : ''} ${key === selected ? 'selected' : ''}`} onClick={() => setSelected(key)}><span>{date.getDate()}</span>{events.length > 0 && <div className="event-dots">{[...new Set(events.map((event) => event.kind))].slice(0, 4).map((kind) => <i className={kind} key={kind} />)}</div>}</button>
          })}</div>
          <div className="calendar-legend"><span><i className="task" />Tasks</span><span><i className="reminder" />Reminders</span><span><i className="habit" />Habits</span><span><i className="activity" />Activities</span></div>
        </section>
        <aside className="content-card day-panel"><div className="section-heading"><div><p className="eyebrow">Selected day</p><h2>{formatDate(selected, { weekday: 'long', month: 'long' })}</h2></div><button className="icon-button" type="button" onClick={() => setAddingActivity(true)} aria-label="Add activity on selected day">＋</button></div>
          {selectedEvents.length ? <div className="day-event-list">{selectedEvents.map((event) => <article key={`${event.kind}-${event.id}`} className={`day-event ${event.kind}`}><i /><div><small>{event.kind}</small><strong>{event.title}</strong><span>{event.time ? formatTime(event.time) : event.dueTime ? formatTime(event.dueTime) : 'Any time'}</span></div>{event.kind === 'activity' && <button className="icon-button danger-text" type="button" onClick={() => actions.deleteActivity(event.id)} aria-label={`Delete ${event.title}`}>×</button>}</article>)}</div> : <EmptyState icon="□" title="An open day" message="No activities are scheduled for this date." />}
        </aside>
      </div>
      {addingActivity && <ActivityForm initialDate={selected} onSave={actions.addActivity} onClose={() => setAddingActivity(false)} />}
    </>
  )
}
