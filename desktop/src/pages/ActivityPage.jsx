import { useState } from 'react'
import { Bell, Calendar as CalendarIcon, CheckSquare } from 'lucide-react'
import CalendarPage from './CalendarPage.jsx'
import RemindersPage from './RemindersPage.jsx'
import TasksPage from './TasksPage.jsx'

const TABS = [
  { id: 'tasks', label: 'Tasks', Icon: CheckSquare },
  { id: 'reminders', label: 'Reminders & Routines', Icon: Bell },
  { id: 'calendar', label: 'Calendar', Icon: CalendarIcon },
]

export default function ActivityPage({ initialTab = 'tasks' }) {
  const [tab, setTab] = useState(initialTab)

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      <div
        role="tablist"
        aria-label="Personal activity sections"
        style={{
          display: 'inline-flex',
          alignSelf: 'flex-start',
          gap: 4,
          padding: 4,
          borderRadius: 10,
          border: '1px solid var(--border)',
          background: 'var(--surface)',
        }}
      >
        {TABS.map(({ id, label, Icon }) => {
          const active = tab === id
          return (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={active}
              className={`button compact ${active ? 'primary' : 'ghost'}`}
              onClick={() => setTab(id)}
              style={{ borderColor: active ? undefined : 'transparent' }}
            >
              <Icon size={14} />
              <span>{label}</span>
            </button>
          )
        })}
      </div>

      {tab === 'tasks' && <TasksPage />}
      {tab === 'reminders' && <RemindersPage />}
      {tab === 'calendar' && <CalendarPage />}
    </div>
  )
}
