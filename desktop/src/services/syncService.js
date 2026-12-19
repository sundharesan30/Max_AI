import { activityApi } from './activityApi.js'
import { habitApi } from './habitApi.js'
import { noteApi } from './noteApi.js'
import { reminderApi } from './reminderApi.js'
import { taskApi } from './taskApi.js'
import { projectApi } from './projectApi.js'
import { preferenceApi } from './preferenceApi.js'

export async function fetchServerData() {
  const [tasks, notes, habits, reminders, activities, projects, serverPreferences] = await Promise.all([
    taskApi.getAll({ limit: 100 }),
    noteApi.getAll({ limit: 100 }),
    habitApi.getAll(),
    reminderApi.getAll({ limit: 100 }),
    activityApi.getAll({ limit: 100 }).catch(() => []),
    projectApi.getAll({ limit: 100 }).catch(() => []),
    preferenceApi.get().catch(() => null),
  ])
  return { tasks, notes, habits, reminders, activities, projects, serverPreferences, serverDashboard: null, serverProgress: null }
}
