import test from 'node:test'
import assert from 'node:assert/strict'
import { groupConversationsByDate, historySection, searchConversations } from '../src/utils/conversationHistory.js'

const now = new Date(2026, 6, 23, 14, 0, 0)

test('conversation history uses familiar daily sections', () => {
  assert.equal(historySection(new Date(2026, 6, 23, 8), now), 'Today')
  assert.equal(historySection(new Date(2026, 6, 22, 18), now), 'Yesterday')
  assert.equal(historySection(new Date(2026, 6, 19, 9), now), 'Previous 7 days')
  assert.equal(historySection(new Date(2026, 5, 1, 9), now), 'Older')
})

test('conversation groups preserve server ordering', () => {
  const conversations = [
    { id: 'a', updatedAt: new Date(2026, 6, 23, 12).toISOString() },
    { id: 'b', updatedAt: new Date(2026, 6, 22, 12).toISOString() },
    { id: 'c', updatedAt: new Date(2026, 6, 23, 10).toISOString() },
  ]
  const groups = groupConversationsByDate(conversations, now)
  assert.deepEqual(groups.map((group) => group.label), ['Today', 'Yesterday'])
  assert.deepEqual(groups[0].conversations.map((item) => item.id), ['a', 'c'])
})

test('conversation search checks titles and previews', () => {
  const conversations = [
    { id: 'a', title: 'College plan', preview: 'React assignment' },
    { id: 'b', title: 'Morning routine', preview: 'English practice' },
  ]
  assert.deepEqual(searchConversations(conversations, 'react').map((item) => item.id), ['a'])
  assert.deepEqual(searchConversations(conversations, 'morning').map((item) => item.id), ['b'])
})
