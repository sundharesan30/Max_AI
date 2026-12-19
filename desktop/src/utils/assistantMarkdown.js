import { Prism } from 'prism-react-renderer'

const languageAliases = {
  csharp: 'csharp',
  cs: 'csharp',
  html: 'markup',
  js: 'javascript',
  jsx: 'jsx',
  py: 'python',
  sh: 'bash',
  shell: 'bash',
  ts: 'typescript',
  tsx: 'tsx',
  xml: 'markup',
}

export function normalizedCodeLanguage(className = '') {
  const requested = className.replace(/^language-/, '').trim().toLowerCase()
  const normalized = languageAliases[requested] || requested || 'text'
  return Prism.languages[normalized] ? normalized : 'text'
}

export function normalizeAssistantText(text) {
  if (typeof text !== 'string') return ''
  let str = text

  if (str.includes('\\n')) {
    str = str
      .replace(/\\r\\n/g, '\n')
      .replace(/\\n/g, '\n')
      .replace(/\\"/g, '"')
      .replace(/\\t/g, '  ')
  }

  str = str.replace(/```([a-zA-Z0-9_+#-]*)\s*([\s\S]*?)```/g, (match, lang, code) => {
    const cleanCode = code
      .replace(/\\n/g, '\n')
      .replace(/\\"/g, '"')
      .replace(/\\t/g, '  ')
      .trim()
    return `\n\`\`\`${lang || 'text'}\n${cleanCode}\n\`\`\`\n`
  })

  return str
}

export function isBlockCode(className = '', content = '') {
  const str = String(content)
  return className.startsWith('language-')
    || str.includes('\n')
    || str.includes('\\n')
    || str.trim().startsWith('public class')
    || str.trim().startsWith('import ')
    || str.length > 40
}

const lineBreakTagPattern = /<br\s*\/?>/gi
const hasLineBreakTagPattern = /<br\s*\/?>/i

function splitTextLineBreaks(node) {
  const value = String(node.value || '')
  const parts = value.split(lineBreakTagPattern)
  if (parts.length === 1) return [node]

  return parts.flatMap((part, index) => {
    const nodes = []
    if (index > 0) nodes.push({ type: 'break' })
    if (part) nodes.push({ ...node, value: part })
    return nodes
  })
}

function normalizeLineBreakNodes(node) {
  if (!node || node.type === 'code' || node.type === 'inlineCode' || !Array.isArray(node.children)) return

  node.children = node.children.flatMap((child) => {
    if (child.type === 'html' && /^<br\s*\/?>$/i.test(String(child.value || '').trim())) {
      return [{ type: 'break' }]
    }
    if (child.type === 'text' && hasLineBreakTagPattern.test(String(child.value || ''))) {
      return splitTextLineBreaks(child)
    }
    normalizeLineBreakNodes(child)
    return [child]
  })
}

// Convert only line-break tags emitted by providers. Other raw HTML remains
// escaped by react-markdown, so an assistant response cannot inject markup.
export function remarkSafeLineBreaks() {
  return (tree) => normalizeLineBreakNodes(tree)
}
