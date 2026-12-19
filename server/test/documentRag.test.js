import test from 'node:test'
import assert from 'node:assert/strict'
import {
  EMBEDDING_DIMENSIONS,
  chunkDocumentText,
  cosineSimilarity,
  deleteAssistantDocument,
  embedText,
  ingestAssistantDocument,
  isDetailedPageRequest,
  mergePdfPageText,
  retrieveDocumentContext,
} from '../src/services/documentRagService.js'

test('scanned page OCR replaces sparse PDF page markers without changing readable pages', () => {
  const merged = mergePdfPageText(
    'Page 1\n1/3\n\nPage 2\nReadable source text\n\nPage 3\n3/3',
    [
      { pageNumber: 1, text: 'Creating a React Context\nconst ThemeContext = createContext();' },
      { pageNumber: 3, text: 'Using the context with useContext.' },
    ],
  )
  assert.match(merged, /Page 1\nCreating a React Context/)
  assert.match(merged, /Page 2\nReadable source text/)
  assert.match(merged, /Page 3\nUsing the context/)
})

test('PDF text is chunked with page provenance and bounded embeddings', () => {
  const text = `Page 1\n${'Overview of the system architecture and installation. '.repeat(45)}\n\nPage 2\n${'Section 4 lists current liabilities, accounts payable, and short-term debt. '.repeat(40)}`
  const chunks = chunkDocumentText(text, { name: 'manual.pdf', mimeType: 'application/pdf' })
  assert.ok(chunks.length >= 4)
  assert.ok(chunks.some((chunk) => chunk.pageStart === 1))
  assert.ok(chunks.some((chunk) => chunk.pageStart === 2 && /liabilities/.test(chunk.content)))
  assert.ok(chunks.every((chunk) => chunk.content.length <= 1_400))
  const embedding = embedText(chunks[0].content)
  assert.equal(embedding.length, EMBEDDING_DIMENSIONS)
  assert.ok(Math.abs(cosineSimilarity(embedding, embedding) - 1) < 0.0001)
})

test('CSV chunks repeat the header so retrieved rows keep their meaning', () => {
  const rows = ['account,category,balance']
  for (let index = 0; index < 180; index += 1) rows.push(`A-${index},liability,${index * 25}`)
  const chunks = chunkDocumentText(rows.join('\n'), { name: 'accounts.csv', mimeType: 'text/csv' })
  assert.ok(chunks.length > 1)
  assert.ok(chunks.every((chunk) => chunk.content.startsWith('account,category,balance')))
})

test('document ingestion derives ownership from the authenticated user and stores chunks atomically', async () => {
  let lookupWhere
  let createData
  const prisma = {
    assistantDocument: {
      async findFirst({ where }) { lookupWhere = where; return null },
      async create({ data }) {
        createData = data
        return {
          id: 'doc-1',
          ...data,
          createdAt: new Date('2026-08-08T00:00:00Z'),
          updatedAt: new Date('2026-08-08T00:00:00Z'),
          _count: { chunks: data.chunks.create.length },
        }
      },
    },
  }
  const document = await ingestAssistantDocument('user-A', {
    kind: 'text',
    name: 'manual.txt',
    mimeType: 'text/plain',
    size: 120,
    text: 'Liabilities include accounts payable and short-term debt. '.repeat(35),
  }, prisma)
  assert.equal(lookupWhere.userId, 'user-A')
  assert.equal(createData.userId, 'user-A')
  assert.ok(createData.chunks.create.length >= 2)
  assert.equal(createData.chunks.create[0].embedding.length, EMBEDDING_DIMENSIONS)
  assert.equal(document.chunkCount, createData.chunks.create.length)
})

test('retrieval is restricted to owned selected documents and ranks the relevant liability chunk first', async () => {
  let documentWhere
  let chunkWhere
  const documents = [{
    id: 'doc-A', name: 'financials.txt', mimeType: 'text/plain', byteSize: 200,
    characterCount: 200, embeddingModel: 'local-hash-v1', createdAt: new Date(), updatedAt: new Date(),
    _count: { chunks: 2 },
  }]
  const prisma = {
    assistantDocument: {
      async findMany({ where }) { documentWhere = where; return documents },
    },
    assistantDocumentChunk: {
      async findMany({ where }) {
        chunkWhere = where
        return [
          { id: 'c1', documentId: 'doc-A', chunkIndex: 0, pageStart: 1, pageEnd: 1, content: 'The company designs blue widgets for industrial customers.', embedding: embedText('blue widgets industrial customers'), document: { id: 'doc-A', name: 'financials.txt' } },
          { id: 'c2', documentId: 'doc-A', chunkIndex: 1, pageStart: 4, pageEnd: 4, content: 'Core liabilities are accounts payable and short-term bank debt.', embedding: embedText('core liabilities accounts payable short-term bank debt'), document: { id: 'doc-A', name: 'financials.txt' } },
        ]
      },
    },
  }
  const result = await retrieveDocumentContext('user-A', 'What are the core liabilities?', ['doc-A'], prisma)
  assert.deepEqual(documentWhere, { userId: 'user-A', id: { in: ['doc-A'] } })
  assert.equal(chunkWhere.document.userId, 'user-A')
  assert.equal(result.sources[0].pageStart, 4)
  assert.match(result.context, /accounts payable/)
  assert.match(result.context, /financials\.txt \| page 4/)
})

test('page-by-page requests retrieve every page in source order', async () => {
  assert.equal(isDetailedPageRequest('Explain all pages one by one'), true)
  const documents = [{
    id: 'doc-pages', name: 'slides.pdf', mimeType: 'application/pdf', byteSize: 500,
    characterCount: 900, embeddingModel: 'local-hash-v1', createdAt: new Date(), updatedAt: new Date(),
    _count: { chunks: 6 },
  }]
  const chunks = Array.from({ length: 6 }, (_, index) => ({
    id: `page-${index + 1}`,
    documentId: 'doc-pages',
    chunkIndex: index,
    pageStart: index + 1,
    pageEnd: index + 1,
    content: `Detailed lesson content for page ${index + 1}.`,
    embedding: embedText(`lesson page ${index + 1}`),
    document: { id: 'doc-pages', name: 'slides.pdf' },
  }))
  const prisma = {
    assistantDocument: { async findMany() { return documents } },
    assistantDocumentChunk: { async findMany() { return [...chunks].reverse() } },
  }

  const result = await retrieveDocumentContext('user-A', 'all 1 by one, explain each page', ['doc-pages'], prisma)
  assert.equal(result.detailedPageRequest, true)
  assert.equal(result.sources.length, 6)
  assert.deepEqual(result.sources.map((source) => source.pageStart), [1, 2, 3, 4, 5, 6])
  assert.match(result.context, /DOCUMENT RESPONSE MODE/)
  assert.ok(result.context.indexOf('page 1.') < result.context.indexOf('page 6.'))
})

test('document deletion includes both resource and authenticated user identifiers', async () => {
  let receivedWhere
  const prisma = {
    assistantDocument: {
      async deleteMany({ where }) { receivedWhere = where; return { count: 0 } },
    },
  }
  await assert.rejects(() => deleteAssistantDocument('user-B', 'doc-A', prisma), (error) => error.status === 404)
  assert.deepEqual(receivedWhere, { id: 'doc-A', userId: 'user-B' })
})
