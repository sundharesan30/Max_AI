import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'

const appSource = await readFile(new URL('../src/App.jsx', import.meta.url), 'utf8')
const sidebarSource = await readFile(new URL('../src/components/layout/Sidebar.jsx', import.meta.url), 'utf8')
const appLayoutSource = await readFile(new URL('../src/components/layout/AppLayout.jsx', import.meta.url), 'utf8')
const onboardingSource = await readFile(new URL('../src/pages/OnboardingPage.jsx', import.meta.url), 'utf8')
const projectsSource = await readFile(new URL('../src/pages/ProjectsPage.jsx', import.meta.url), 'utf8')
const filesSource = await readFile(new URL('../src/pages/FilesPage.jsx', import.meta.url), 'utf8')
const agentSource = await readFile(new URL('../src/pages/AgentPage.jsx', import.meta.url), 'utf8')
const activitySource = await readFile(new URL('../src/pages/ActivityPage.jsx', import.meta.url), 'utf8')
const connectorsSource = await readFile(new URL('../src/pages/ConnectedAppsPage.jsx', import.meta.url), 'utf8')
const automationsSource = await readFile(new URL('../src/pages/AutomationsPage.jsx', import.meta.url), 'utf8')
const chatSource = await readFile(new URL('../src/pages/AssistantPageCloud.jsx', import.meta.url), 'utf8')
const windowManagerSource = await readFile(new URL('../electron/windowManager.cjs', import.meta.url), 'utf8')

test('Consolidated navigation retires legacy studio/memory pages and defaults to clean Chat home', () => {
  assert.match(appSource, /useState\('chat'\)/)
  for (const retired of [
    'AcademicPage', 'SyllabusPage', 'MaterialsPage', 'LearningStudioPage', 'StudyPlannerPage',
    'AdaptiveLearningPage', 'QuizPage', 'AnalysisPage', 'DashboardPage',
    'MemoryPage', 'NotesPage', 'HabitsPage', 'SpokenPracticePage', 'PromptStudioPage',
  ]) {
    assert.doesNotMatch(appSource, new RegExp(retired), `${retired} should not be registered in App.jsx`)
  }
  for (const active of ['ProjectsPage', 'FilesPage', 'ActivityPage', 'ConnectedAppsPage', 'AutomationsPage', 'SettingsPage']) {
    assert.match(appSource, new RegExp(active), `${active} should be wired in App.jsx`)
  }
})

test('Sidebar presents streamlined personal assistant navigation and conversation history controls', () => {
  assert.match(sidebarSource, /New conversation/)
  assert.match(sidebarSource, /id:\s*'chat'/)
  assert.match(sidebarSource, /id:\s*'projects'/)
  assert.match(sidebarSource, /id:\s*'activity'/)
  assert.match(sidebarSource, /id:\s*'connectors'/)
  assert.match(sidebarSource, /id:\s*'automations'/)
  assert.doesNotMatch(sidebarSource, /id:\s*'memory'/)
  assert.doesNotMatch(sidebarSource, /id:\s*'spoken'/)
  assert.doesNotMatch(sidebarSource, /id:\s*'prompts'/)
  assert.match(sidebarSource, /sidebar-history/)
  assert.match(sidebarSource, /\(group\.conversations \|\| \[\]\)\.map/)
  assert.match(sidebarSource, /onBulkDeleteConversations/)
  assert.match(sidebarSource, /onClearAllConversations/)
  assert.match(sidebarSource, /onExportConversations/)
  assert.doesNotMatch(appLayoutSource, /LightRays|SoftAurora/)
})

test('Onboarding and Chat home display unified MAX identity', () => {
  assert.match(onboardingSource, /Your Personal AI\. Your Computer\. Your World\./)
  assert.match(chatSource, /Hey! I'm Max\. What can I do for you\?/)
  assert.match(chatSource, /Your Personal AI\. Your Computer\. Your World\./)
  assert.doesNotMatch(chatSource, /manager@company\.com|notifications@college\.edu/)
})

test('Consolidated workspace pages wire real authenticated APIs and desktop controls', () => {
  assert.match(projectsSource, /projectApi\.get/)
  assert.match(projectsSource, /pickTrustedFolder/)
  assert.match(filesSource, /assistantApi\.analyzeDocuments/)
  assert.match(activitySource, /TasksPage/)
  assert.match(activitySource, /RemindersPage/)
  assert.match(activitySource, /CalendarPage/)
  assert.match(connectorsSource, /connectorApi\.authorize/)
  assert.match(automationsSource, /AgentPage/)
  assert.match(agentSource, /executeDesktopAgentStep/)
  assert.match(agentSource, /agentApi\.recordAudit/)
})

test('Electron BrowserWindow maintains strict security isolation', () => {
  assert.match(windowManagerSource, /contextIsolation:\s*true/)
  assert.match(windowManagerSource, /nodeIntegration:\s*false/)
  assert.match(windowManagerSource, /sandbox:\s*true/)
})
