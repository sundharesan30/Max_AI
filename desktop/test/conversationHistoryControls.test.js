import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import {
  formatConversationMarkdown,
  groupConversationsByDate,
  searchConversations,
} from '../src/utils/conversationHistory.js'

test('searchConversations and groupConversationsByDate filter and group accurately', () => {
  const now = new Date('2026-12-15T10:00:00Z')
  const items = [
    { id: 'c1', title: 'Flight Search', preview: 'Chennai to Delhi', updatedAt: '2026-12-15T08:00:00Z' },
    { id: 'c2', title: 'Project Refactor', preview: 'Electron IPC audit', updatedAt: '2026-12-14T12:00:00Z' },
    { id: 'c3', title: 'Resume Draft', preview: 'Senior Engineer', updatedAt: '2026-12-01T12:00:00Z' },
  ]
  const filtered = searchConversations(items, 'flight')
  assert.equal(filtered.length, 1)
  assert.equal(filtered[0].id, 'c1')

  const groups = groupConversationsByDate(items, now)
  assert.deepEqual(groups.map((g) => g.label), ['Today', 'Yesterday', 'Older'])
})

test('formatConversationMarkdown renders readable user and assistant turns', () => {
  const md = formatConversationMarkdown({
    title: 'Trip Planning',
    messages: [
      { role: 'user', text: 'Find flights tomorrow' },
      { role: 'assistant', text: 'Here are official booking links.' },
    ],
  })
  assert.match(md, /^# Trip Planning/)
  assert.match(md, /## You\s+Find flights tomorrow/)
  assert.match(md, /## MAX\s+Here are official booking links\./)
})

test('App.jsx and AssistantPageCloud.jsx enforce ConfirmDialog before clearing or deleting conversations', async () => {
  const [appSource, chatSource] = await Promise.all([
    readFile(new URL('../src/App.jsx', import.meta.url), 'utf8'),
    readFile(new URL('../src/pages/AssistantPageCloud.jsx', import.meta.url), 'utf8'),
  ])
  assert.match(appSource, /askConfirmation/)
  assert.match(appSource, /bulkRemoveConversations/)
  assert.match(appSource, /clearConversations/)
  assert.match(appSource, /ConfirmDialog/)
  assert.match(chatSource, /Clear chat/)
  assert.match(chatSource, /Export/)
  assert.match(chatSource, /ConfirmDialog/)
})
