function startOfLocalDay(value = new Date()) {
  const date = new Date(value)
  return new Date(date.getFullYear(), date.getMonth(), date.getDate())
}

export function historySection(value, now = new Date()) {
  const date = startOfLocalDay(value)
  const today = startOfLocalDay(now)
  const difference = Math.floor((today - date) / 86_400_000)
  if (difference <= 0) return 'Today'
  if (difference === 1) return 'Yesterday'
  if (difference < 7) return 'Previous 7 days'
  return 'Older'
}

export function groupConversationsByDate(conversations, now = new Date()) {
  const safeList = Array.isArray(conversations) ? conversations : []
  const order = ['Today', 'Yesterday', 'Previous 7 days', 'Older']
  const groups = new Map(order.map((label) => [label, []]))
  safeList.forEach((conversation) => {
    if (!conversation || typeof conversation !== 'object') return
    const rawDate = conversation.lastMessageAt || conversation.updatedAt || conversation.createdAt || now
    const parsedDate = new Date(rawDate)
    const label = Number.isNaN(parsedDate.getTime()) ? 'Today' : historySection(parsedDate, now)
    groups.get(label).push(conversation)
  })
  return order
    .map((label) => ({ label, conversations: groups.get(label) }))
    .filter((group) => group.conversations.length)
}

export function searchConversations(conversations, query) {
  const safeList = Array.isArray(conversations) ? conversations : []
  const value = String(query || '').trim().toLocaleLowerCase()
  if (!value) return safeList
  return safeList.filter((conversation) =>
    conversation && `${conversation.title || ''} ${conversation.preview || ''}`.toLocaleLowerCase().includes(value))
}

export function formatConversationMarkdown({ title = 'MAX Conversation', messages = [] } = {}) {
  const header = `# ${title}\n_Exported: ${new Date().toISOString()}_\n\n`
  const body = (Array.isArray(messages) ? messages : []).map((msg) => {
    const label = msg.role === 'user' ? 'You' : 'MAX'
    return `## ${label}\n\n${msg.text || msg.content || ''}\n`
  }).join('\n---\n\n')
  return `${header}${body}`
}

export function downloadExportArtifact({ filename, content, mimeType = 'text/markdown' }) {
  const blob = new Blob([content], { type: `${mimeType};charset=utf-8` })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  document.body.appendChild(link)
  link.click()
  link.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}
