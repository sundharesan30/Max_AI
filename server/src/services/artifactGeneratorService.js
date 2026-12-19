import path from 'node:path'
import PDFDocument from 'pdfkit'
import { Document, HeadingLevel, Packer, Paragraph, TextRun } from 'docx'
import PptxGenJS from 'pptxgenjs'
import * as XLSX from 'xlsx'
import { ApiError } from '../utils/apiError.js'

export const DELIVERABLE_KINDS = Object.freeze([
  'resume',
  'cover_letter',
  'report',
  'presentation',
  'spreadsheet',
  'csv',
  'business_plan',
  'proposal',
  'documentation',
  'website',
  'app',
  'code',
])

export const DELIVERABLE_FORMATS = Object.freeze([
  'pdf',
  'docx',
  'pptx',
  'xlsx',
  'csv',
  'html',
  'md',
  'json',
  'txt',
])

const MIME_BY_FORMAT = Object.freeze({
  pdf: 'application/pdf',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  csv: 'text/csv',
  html: 'text/html',
  md: 'text/markdown',
  json: 'application/json',
  txt: 'text/plain',
})

function safeFileSlug(title, kind, format) {
  const base = String(title || kind || 'max-deliverable')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 64) || 'max-deliverable'
  return `${base}.${format}`
}

function escapeCsvCell(value) {
  const text = String(value ?? '')
  if (/[",\r\n]/.test(text)) {
    return `"${text.replace(/"/g, '""')}"`
  }
  return text
}

function escapeHtml(text) {
  return String(text ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
}

function buildStructuredContent(input) {
  const kind = DELIVERABLE_KINDS.includes(input.kind) ? input.kind : 'report'
  const title = String(input.title || '').trim() || `${kind.replaceAll('_', ' ')} Deliverable`
  const prompt = String(input.prompt || '').trim()
  const inputSections = Array.isArray(input.sections) ? input.sections.filter((s) => s?.heading || s?.body) : []
  const inputRows = Array.isArray(input.tableRows) ? input.tableRows.filter((r) => Array.isArray(r) && r.length) : []

  if (inputSections.length || inputRows.length) {
    return {
      title,
      subtitle: input.subtitle ? String(input.subtitle).trim() : prompt.slice(0, 140),
      sections: inputSections.map((s) => ({
        heading: String(s.heading || 'Section').trim(),
        body: String(s.body || '').trim(),
        bullets: Array.isArray(s.bullets) ? s.bullets.map((b) => String(b).trim()).filter(Boolean) : [],
      })),
      tableRows: inputRows,
    }
  }

  const promptLines = prompt.split(/\r?\n/).map((l) => l.trim()).filter(Boolean)
  const bulletLines = promptLines.filter((l) => /^[-*•]\s+/.test(l)).map((l) => l.replace(/^[-*•]\s+/, ''))
  const bodyText = promptLines.filter((l) => !/^[-*•]\s+/.test(l)).join('\n\n') || `Prepared for: ${title}.`

  const templates = {
    resume: [
      { heading: 'Professional Summary', body: bodyText, bullets: [] },
      { heading: 'Core Skills & Highlights', body: '', bullets: bulletLines.length ? bulletLines : ['Add core technical skills, years of experience, and achievements here.'] },
      { heading: 'Experience & Education', body: 'Replace placeholders with verified employers, project outcomes, dates, and degree credentials.', bullets: [] },
    ],
    cover_letter: [
      { heading: 'Opening', body: `Dear Hiring Manager,\n\n${bodyText}`, bullets: [] },
      { heading: 'Why I Am a Strong Fit', body: '', bullets: bulletLines.length ? bulletLines : ['Align experience directly with role requirements.'] },
      { heading: 'Closing', body: 'Sincerely,\n[Your Name]', bullets: [] },
    ],
    business_plan: [
      { heading: 'Executive Summary', body: bodyText, bullets: [] },
      { heading: 'Value Proposition & Market', body: 'Target audience, problem statement, and differentiation.', bullets: bulletLines },
      { heading: 'Operations & Milestones', body: 'Delivery roadmap, key milestones, and measurable review targets.', bullets: [] },
    ],
    proposal: [
      { heading: 'Project Scope & Objective', body: bodyText, bullets: [] },
      { heading: 'Deliverables & Timeline', body: '', bullets: bulletLines.length ? bulletLines : ['Phase 1: Discovery', 'Phase 2: Implementation', 'Phase 3: Verification'] },
      { heading: 'Next Steps', body: 'Review deliverables, approve milestones, and confirm schedule.', bullets: [] },
    ],
  }

  const sections = templates[kind] || [
    { heading: 'Overview', body: bodyText, bullets: [] },
    ...(bulletLines.length ? [{ heading: 'Key Points', body: '', bullets: bulletLines }] : []),
    { heading: 'Action Items & Notes', body: 'Generated with MAX Create Anything Workspace.', bullets: [] },
  ]

  const defaultRows = inputRows.length
    ? inputRows
    : [
      ['Item', 'Category', 'Details', 'Status'],
      [title, kind.replaceAll('_', ' '), prompt.slice(0, 120) || 'Initial draft item', 'Ready'],
    ]

  return {
    title,
    subtitle: `Generated by MAX · ${new Date().toISOString().slice(0, 10)}`,
    sections,
    tableRows: defaultRows,
  }
}

async function generatePdfBuffer(structured) {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: 'A4', margin: 54 })
    const chunks = []
    doc.on('data', (chunk) => chunks.push(chunk))
    doc.on('end', () => resolve(Buffer.concat(chunks)))
    doc.on('error', reject)

    doc.fontSize(20).fillColor('#111827').text(structured.title)
    if (structured.subtitle) {
      doc.moveDown(0.3).fontSize(10).fillColor('#4b5563').text(structured.subtitle)
    }
    doc.moveDown(1)

    for (const section of structured.sections) {
      doc.fontSize(13).fillColor('#111827').text(section.heading)
      doc.moveDown(0.25)
      if (section.body) {
        doc.fontSize(10.5).fillColor('#1f2937').text(section.body, { lineGap: 3 })
      }
      for (const bullet of section.bullets || []) {
        doc.fontSize(10.5).fillColor('#1f2937').text(`• ${bullet}`, { indent: 12, lineGap: 2 })
      }
      doc.moveDown(0.8)
    }

    doc.end()
  })
}

async function generateDocxBuffer(structured) {
  const children = [
    new Paragraph({
      text: structured.title,
      heading: HeadingLevel.TITLE,
    }),
  ]
  if (structured.subtitle) {
    children.push(new Paragraph({ children: [new TextRun({ text: structured.subtitle, italics: true, color: '555555' })] }))
  }
  for (const section of structured.sections) {
    children.push(new Paragraph({ text: section.heading, heading: HeadingLevel.HEADING_2 }))
    if (section.body) {
      for (const line of section.body.split(/\r?\n/)) {
        if (line.trim()) children.push(new Paragraph({ text: line.trim() }))
      }
    }
    for (const bullet of section.bullets || []) {
      children.push(new Paragraph({ text: bullet, bullet: { level: 0 } }))
    }
  }
  const doc = new Document({ sections: [{ properties: {}, children }] })
  return Packer.toBuffer(doc)
}

async function generatePptxBuffer(structured) {
  const pptx = new PptxGenJS()
  pptx.layout = 'LAYOUT_WIDE'
  pptx.title = structured.title

  const titleSlide = pptx.addSlide()
  titleSlide.background = { color: '111318' }
  titleSlide.addText(structured.title, { x: 0.8, y: 2.1, w: 11.5, h: 1.2, fontSize: 32, bold: true, color: 'F8FAFC' })
  if (structured.subtitle) {
    titleSlide.addText(structured.subtitle, { x: 0.8, y: 3.4, w: 11.5, h: 0.7, fontSize: 16, color: '9CA3AF' })
  }

  for (const section of structured.sections) {
    const slide = pptx.addSlide()
    slide.background = { color: '161920' }
    slide.addText(section.heading, { x: 0.8, y: 0.6, w: 11.5, h: 0.8, fontSize: 24, bold: true, color: 'F8FAFC' })
    const contentLines = [
      ...(section.body ? section.body.split(/\r?\n/).filter(Boolean) : []),
      ...(section.bullets || []).map((b) => `• ${b}`),
    ]
    slide.addText(contentLines.join('\n') || 'Details pending', {
      x: 0.8,
      y: 1.5,
      w: 11.5,
      h: 4.8,
      fontSize: 15,
      color: 'E5E7EB',
      valign: 'top',
    })
  }

  const out = await pptx.write({ outputType: 'nodebuffer' })
  return Buffer.isBuffer(out) ? out : Buffer.from(out)
}

function generateXlsxBuffer(structured) {
  const wb = XLSX.utils.book_new()
  const ws = XLSX.utils.aoa_to_sheet(structured.tableRows)
  XLSX.utils.book_append_sheet(wb, ws, 'Data')
  const out = XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' })
  return Buffer.isBuffer(out) ? out : Buffer.from(out)
}

function generateCsvBuffer(structured) {
  const text = structured.tableRows.map((row) => row.map(escapeCsvCell).join(',')).join('\r\n')
  return Buffer.from(`${text}\r\n`, 'utf8')
}

function generateHtmlWebsiteBuffer(structured, kind = 'website') {
  const sectionsHtml = structured.sections
    .map((sec) => `
      <section class="card">
        <h2>${escapeHtml(sec.heading)}</h2>
        ${sec.body ? `<p>${escapeHtml(sec.body).replace(/\n/g, '<br>')}</p>` : ''}
        ${(sec.bullets || []).length ? `<ul>${sec.bullets.map((b) => `<li>${escapeHtml(b)}</li>`).join('')}</ul>` : ''}
      </section>
    `)
    .join('\n')

  const html = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${escapeHtml(structured.title)}</title>
  <style>
    :root { color-scheme: dark; --bg: #0d0e11; --surface: #16181d; --border: #2a2e38; --text: #f3f4f6; --muted: #9ca3af; }
    * { box-sizing: border-box; }
    body { margin: 0; font-family: system-ui, -apple-system, sans-serif; background: var(--bg); color: var(--text); line-height: 1.6; }
    header, main { max-width: 920px; margin: 0 auto; padding: 28px 20px; }
    h1 { margin: 0 0 8px; font-size: 2rem; }
    .sub { color: var(--muted); margin: 0; }
    .grid { display: grid; gap: 16px; }
    .card { background: var(--surface); border: 1px solid var(--border); border-radius: 12px; padding: 18px 20px; }
    h2 { margin-top: 0; font-size: 1.15rem; }
    ${kind === 'app' ? '.toolbar { display: flex; gap: 8px; margin-bottom: 16px; } button { background: #262b36; color: #f9fafb; border: 1px solid #3a4152; border-radius: 8px; padding: 8px 12px; cursor: pointer; }' : ''}
  </style>
</head>
<body>
  <header>
    <h1>${escapeHtml(structured.title)}</h1>
    <p class="sub">${escapeHtml(structured.subtitle)}</p>
  </header>
  <main class="grid">
    ${kind === 'app' ? '<div class="toolbar"><button type="button" onclick="window.print()">Print / Save</button></div>' : ''}
    ${sectionsHtml}
  </main>
</body>
</html>
`
  return Buffer.from(html, 'utf8')
}

function generateMarkdownBuffer(structured) {
  const parts = [`# ${structured.title}`, `_${structured.subtitle}_`, '']
  for (const s of structured.sections) {
    parts.push(`## ${s.heading}`)
    if (s.body) parts.push('', s.body)
    if (s.bullets?.length) parts.push('', ...s.bullets.map((b) => `- ${b}`))
    parts.push('')
  }
  return Buffer.from(parts.join('\n'), 'utf8')
}

export function verifyGeneratedArtifact(format, buffer) {
  if (!Buffer.isBuffer(buffer) || buffer.length === 0) {
    throw new ApiError(500, 'Generated deliverable produced an empty buffer.')
  }
  if (format === 'pdf') {
    if (buffer.subarray(0, 5).toString('ascii') !== '%PDF-') {
      throw new ApiError(500, 'PDF verification failed: invalid %PDF header.')
    }
  } else if (['docx', 'pptx', 'xlsx'].includes(format)) {
    if (buffer[0] !== 0x50 || buffer[1] !== 0x4b) {
      throw new ApiError(500, `${format.toUpperCase()} verification failed: invalid OOXML archive header.`)
    }
  } else if (format === 'html') {
    const text = buffer.toString('utf8')
    if (!/<html/i.test(text) || !/<\/html>/i.test(text)) {
      throw new ApiError(500, 'HTML verification failed: missing complete document structure.')
    }
  }
  return true
}

export async function generateDeliverableArtifact(input = {}) {
  const format = DELIVERABLE_FORMATS.includes(input.format) ? input.format : 'pdf'
  const kind = DELIVERABLE_KINDS.includes(input.kind) ? input.kind : 'report'
  const structured = buildStructuredContent({ ...input, kind })

  let buffer
  if (format === 'pdf') buffer = await generatePdfBuffer(structured)
  else if (format === 'docx') buffer = await generateDocxBuffer(structured)
  else if (format === 'pptx') buffer = await generatePptxBuffer(structured)
  else if (format === 'xlsx') buffer = generateXlsxBuffer(structured)
  else if (format === 'csv') buffer = generateCsvBuffer(structured)
  else if (format === 'html') buffer = generateHtmlWebsiteBuffer(structured, kind)
  else if (format === 'json') buffer = Buffer.from(JSON.stringify(structured, null, 2), 'utf8')
  else buffer = generateMarkdownBuffer(structured)

  verifyGeneratedArtifact(format, buffer)

  const filename = safeFileSlug(structured.title, kind, format)
  const previewText = ['csv', 'html', 'md', 'json', 'txt'].includes(format)
    ? buffer.toString('utf8').slice(0, 4000)
    : generateMarkdownBuffer(structured).toString('utf8').slice(0, 4000)

  return {
    filename,
    title: structured.title,
    kind,
    format,
    mimeType: MIME_BY_FORMAT[format] || 'application/octet-stream',
    sizeBytes: buffer.length,
    verified: true,
    previewText,
    base64: buffer.toString('base64'),
  }
}

export function detectDirectDeliverableRequest(message) {
  const text = String(message || '').trim()
  if (!text) return null
  const hasEnglishVerb = /\b(?:create|generate|make|build|prepare|draft|export|write)\b/i.test(text)
  const hasTanglishVerb = /\b(?:resume|cv|cover\s+letter|report|pdf|pptx?|docx?|xlsx?)\b.*\b(?:ready|create|prepare|make|export)\s+pannu(?:nga)?\b/i.test(text)
  if (!hasEnglishVerb && !hasTanglishVerb) return null
  // Do not intercept file-system ops, images, tasks, reminders, emails, notes, habits, or folders
  if (/\b(?:folder|directory|task|note|habit|reminder|email|mail|whatsapp|image|photo|picture|poster)\b/i.test(text)) {
    return null
  }
  if (/\bcreate\s+(?:a\s+)?file\b/i.test(text)) return null

  const formatMatch = text.match(/\b(pdf|docx|word\s+doc(?:ument)?|pptx|powerpoint|xlsx|excel|csv|html|markdown|md)\b/i)
  let explicitFormat = null
  if (formatMatch) {
    const rawFmt = formatMatch[1].toLowerCase()
    if (rawFmt.startsWith('word')) explicitFormat = 'docx'
    else if (rawFmt === 'powerpoint') explicitFormat = 'pptx'
    else if (rawFmt === 'excel') explicitFormat = 'xlsx'
    else if (rawFmt === 'markdown') explicitFormat = 'md'
    else explicitFormat = rawFmt
  }

  let kind = null
  let defaultFormat = 'pdf'
  if (/\bresume|cv\b/i.test(text)) { kind = 'resume'; defaultFormat = 'pdf' }
  else if (/\bcover\s+letter\b/i.test(text)) { kind = 'cover_letter'; defaultFormat = 'docx' }
  else if (/\bpresentation|slides?|deck|pptx\b/i.test(text)) { kind = 'presentation'; defaultFormat = 'pptx' }
  else if (/\bspreadsheet|xlsx|excel\b/i.test(text)) { kind = 'spreadsheet'; defaultFormat = 'xlsx' }
  else if (/\bcsv\b/i.test(text)) { kind = 'csv'; defaultFormat = 'csv' }
  else if (/\bbusiness\s+plan\b/i.test(text)) { kind = 'business_plan'; defaultFormat = 'docx' }
  else if (/\bproposal\b/i.test(text)) { kind = 'proposal'; defaultFormat = 'pdf' }
  else if (/\bwebsite|landing\s+page|web\s*page\b/i.test(text)) { kind = 'website'; defaultFormat = 'html' }
  else if (/\b(?:simple\s+|web\s+)?app(?:lication)?\b/i.test(text)) { kind = 'app'; defaultFormat = 'html' }
  else if (/\bdocumentation\b/i.test(text)) { kind = 'documentation'; defaultFormat = 'md' }
  else if (/\breport\b/i.test(text) || explicitFormat) { kind = 'report'; defaultFormat = explicitFormat || 'pdf' }

  if (!kind) return null

  const format = explicitFormat || defaultFormat
  const strippedTopic = text
    .replace(/^(?:please\s+|oru\s+)?(?:create|generate|make|build|prepare|draft|export|write)\s+(?:me\s+)?(?:a|an|my)?\s*/i, '')
    .replace(/\b(?:ready|create|prepare|make|export)\s+pannu(?:nga)?\b/gi, '')
    .replace(/\b(pdf|docx|pptx|xlsx|csv|html|markdown)\b/gi, '')
    .replace(/\b(resume|cv|cover\s+letter|presentation|slides?|deck|spreadsheet|business\s+plan|proposal|website|landing\s+page|web\s+app|application|documentation|report)\b/gi, '')
    .replace(/\b(?:for\s+me|for\s+myself|enakku)\b/gi, '')
    .replace(/^\s*(?:for|on|about|of)\s+/i, '')
    .replace(/[?.!]+$/, '')
    .replace(/\s+/g, ' ')
    .trim()

  const missingDetails = []
  if (!strippedTopic) {
    if (kind === 'resume' || kind === 'cover_letter') {
      missingDetails.push('target role, key skills, and experience highlights')
    } else if (kind === 'spreadsheet' || kind === 'csv') {
      missingDetails.push('column headers or data rows to include')
    } else {
      missingDetails.push('topic, key sections, or goals')
    }
  }

  const title = strippedTopic
    ? `${strippedTopic.slice(0, 80)} (${kind.replaceAll('_', ' ')})`
    : `MAX ${kind.replaceAll('_', ' ')}`

  return {
    kind,
    format,
    title,
    topic: strippedTopic,
    missingDetails,
  }
}

export async function handleChatDeliverableTurn({
  message,
  env = {},
  userProfile = null,
  memories = [],
  projects = [],
} = {}) {
  const spec = detectDirectDeliverableRequest(message)
  if (!spec) return { handled: false }

  // Enrich resume / cover_letter from verified user-approved profile & memory context
  if ((spec.kind === 'resume' || spec.kind === 'cover_letter') && spec.missingDetails.length > 0) {
    const careerMemories = (Array.isArray(memories) ? memories : [])
      .filter((m) => ['PROFILE', 'WORK', 'PROJECT', 'GOAL', 'TOOL', 'ACADEMIC'].includes(m.category))
      .map((m) => m.content)
    const projectLines = (Array.isArray(projects) ? projects : [])
      .slice(0, 3)
      .map((p) => (p.description ? `${p.name}: ${p.description}` : p.name))

    if (careerMemories.length >= 2) {
      const candidateName = userProfile?.name || 'Candidate'
      const richPrompt = [
        userProfile?.name ? `- Candidate: ${userProfile.name}` : '',
        ...careerMemories.slice(0, 6).map((c) => `- ${c}`),
        ...projectLines.map((p) => `- Project: ${p}`),
        `- Format: ${spec.format.toUpperCase()}`,
      ].filter(Boolean).join('\n')

      const artifact = await generateDeliverableArtifact({
        kind: spec.kind,
        format: spec.format,
        title: `${candidateName} ${spec.kind === 'resume' ? 'Resume' : 'Cover Letter'}`,
        prompt: richPrompt,
      })

      return {
        handled: true,
        needsInput: false,
        artifact,
        reply: `I pulled your saved profile details${projectLines.length ? ' and active projects' : ''} to build **${artifact.filename}** (${artifact.sizeBytes.toLocaleString()} bytes, \`${artifact.format.toUpperCase()}\`). Want me to tailor it for a specific job title or add any experience highlights? Use **Save to Computer** below to save it cleanly.`,
      }
    }

    const memoryHint = careerMemories.length === 1 || userProfile?.name
      ? ` I already know ${[userProfile?.name ? `your name (${userProfile.name})` : '', careerMemories[0] || ''].filter(Boolean).join(' and ')}.`
      : ''
    return {
      handled: true,
      needsInput: true,
      artifact: null,
      reply: `I can put together a sharp **${spec.format.toUpperCase()} ${spec.kind.replaceAll('_', ' ')}** for you!${memoryHint} Share your **${spec.missingDetails.join(' and ')}**, and I'll generate the file right away.`,
    }
  }

  if (spec.missingDetails.length > 0) {
    return {
      handled: true,
      needsInput: true,
      artifact: null,
      reply: `I can generate a real verified **${spec.format.toUpperCase()} ${spec.kind.replaceAll('_', ' ')}** for you — just tell me the **${spec.missingDetails.join(' and ')}** so it's genuinely tailored instead of filler.`,
    }
  }

  const prompt = `${spec.topic}\n- Output format: ${spec.format.toUpperCase()}\n- Prepared directly from your prompt specifications.`
  const artifact = await generateDeliverableArtifact({
    kind: spec.kind,
    format: spec.format,
    title: spec.title,
    prompt,
  })

  return {
    handled: true,
    needsInput: false,
    artifact,
    reply: `Done — created and verified **${artifact.filename}** (${artifact.sizeBytes.toLocaleString()} bytes, \`${artifact.format.toUpperCase()}\`). Use **Save to Computer** below to save it where you want, or **Share** to generate a link.`,
  }
}
