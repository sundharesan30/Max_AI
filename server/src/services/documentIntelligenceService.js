import OpenAI from 'openai'
import { getPrisma } from '../config/database.js'
import { getEnv } from '../config/env.js'
import { ApiError, notFound } from '../utils/apiError.js'
import { resolveOwnedDocuments, retrieveDocumentContext } from './documentRagService.js'
import { withProviderControl } from './aiRequestManager.js'

function pickConfiguredProvider(env = getEnv()) {
  const candidates = [
    { id: env.ASSISTANT_PROVIDER, key: env.ASSISTANT_PROVIDER === 'openai' ? env.OPENAI_API_KEY : env.ASSISTANT_PROVIDER === 'gemini' ? env.GEMINI_API_KEY : env.GROQ_API_KEY },
    { id: 'groq', key: env.GROQ_API_KEY, model: env.GROQ_MODEL, baseURL: 'https://api.groq.com/openai/v1' },
    { id: 'gemini', key: env.GEMINI_API_KEY, model: env.GEMINI_MODEL, baseURL: 'https://generativelanguage.googleapis.com/v1beta/openai/' },
    { id: 'openai', key: env.OPENAI_API_KEY, model: env.OPENAI_MODEL, baseURL: undefined },
  ]
  const configs = {
    groq: { key: env.GROQ_API_KEY, model: env.GROQ_MODEL, baseURL: 'https://api.groq.com/openai/v1' },
    gemini: { key: env.GEMINI_API_KEY, model: env.GEMINI_MODEL, baseURL: 'https://generativelanguage.googleapis.com/v1beta/openai/' },
    openai: { key: env.OPENAI_API_KEY, model: env.OPENAI_MODEL, baseURL: undefined },
  }
  for (const item of candidates) {
    const cfg = configs[item.id]
    if (cfg && String(cfg.key || '').trim()) {
      return { provider: item.id, ...cfg }
    }
  }
  return null
}

export async function assignDocumentToProject(userId, documentId, projectId = null) {
  const prisma = getPrisma()
  const doc = await prisma.assistantDocument.findFirst({ where: { id: documentId, userId } })
  if (!doc) throw notFound('Document')
  if (projectId) {
    const project = await prisma.project.findFirst({ where: { id: projectId, userId }, select: { id: true } })
    if (!project) throw notFound('Project')
  }
  return prisma.assistantDocument.update({
    where: { id: documentId },
    data: { projectId: projectId || null },
    include: { _count: { select: { chunks: true } } },
  })
}

export async function analyzeUserDocuments(userId, { documentIds, mode = 'compare', prompt = '' }) {
  const prisma = getPrisma()
  const docs = await resolveOwnedDocuments(userId, documentIds, prisma)
  if (!docs.length) throw new ApiError(400, 'Select at least one document to analyze')
  if (mode === 'compare' && docs.length < 2) {
    throw new ApiError(400, 'Select at least two documents to compare')
  }

  const query = prompt?.trim()
    || (mode === 'compare' ? 'key topics, differences, overlaps, metrics, conclusions' : 'executive summary, key findings, action items')
  const retrieved = await retrieveDocumentContext(userId, query, docs.map((d) => d.id), prisma)

  const deterministicSummary = docs.map((doc) => (
    `- **${doc.name}** (${doc.mimeType}, ${doc.characterCount.toLocaleString()} chars, ${doc.chunkCount} chunks)`
  )).join('\n')

  const provider = pickConfiguredProvider()
  if (!provider) {
    return {
      mode,
      documents: docs,
      sources: retrieved.sources,
      report: `### Document Analysis (${mode === 'compare' ? 'Comparison' : 'Structured Report'})\n\n${deterministicSummary}\n\n#### Extracted Passages\n${retrieved.sources.map((s) => `- **${s.name}** (${s.location})`).join('\n') || 'No passages retrieved.'}`,
      aiGenerated: false,
    }
  }

  try {
    const client = new OpenAI({ apiKey: provider.key, baseURL: provider.baseURL, timeout: 22_000, maxRetries: 0 })
    const instruction = mode === 'compare'
      ? 'Compare the provided documents objectively. Highlight key similarities, differences, gaps, and cite sources inline as [filename, location].'
      : 'Produce a clean, structured Markdown report synthesizing the provided documents with an Executive Summary, Key Findings, and Recommended Next Steps. Cite sources inline as [filename, location].'

    const { value: completion } = await withProviderControl(
      { provider: provider.provider, model: provider.model, operation: 'document_analysis', maxConcurrency: 2, maxRetries: 1 },
      ({ signal }) => client.chat.completions.create({
        model: provider.model,
        messages: [
          { role: 'system', content: `${instruction}\nDo not invent facts absent from the excerpts.` },
          { role: 'user', content: `${prompt ? `Focus: ${prompt}\n\n` : ''}${retrieved.context}` },
        ],
        temperature: 0.2,
        max_tokens: 2000,
      }, { signal }),
    )

    const content = String(completion.choices?.[0]?.message?.content || '').trim()
    if (content) {
      return {
        mode,
        documents: docs,
        sources: retrieved.sources,
        report: content,
        aiGenerated: true,
      }
    }
  } catch {
    // Fall back safely to deterministic excerpt listing
  }

  return {
    mode,
    documents: docs,
    sources: retrieved.sources,
    report: `### Document Analysis\n\n${deterministicSummary}\n\n*(AI synthesis was unavailable; showing document metadata and grounded locations.)*`,
    aiGenerated: false,
  }
}
