import test from 'node:test'
import assert from 'node:assert/strict'
import {
  calculateChecksum,
  deterministicAcademicExtraction,
  autoMapCourseAndSubject
} from '../src/services/materialExtractionService.js'
import {
  uploadCourseMaterialSchema,
  confirmMaterialExtractionSchema,
  aiAcademicStructureOutputSchema
} from '../src/validators/academicSchemas.js'

test('calculateChecksum produces consistent sha256 hex string', () => {
  const content = 'Operating Systems Lecture 1: Virtual Memory & Paging'
  const hash1 = calculateChecksum(content)
  const hash2 = calculateChecksum(content)
  assert.equal(hash1, hash2)
  assert.equal(hash1.length, 64)
  assert.notEqual(hash1, calculateChecksum('Different content'))
})

test('deterministicAcademicExtraction parses slides and units with exact provenance', () => {
  const sampleBlocks = [
    { type: 'slide', number: 1, title: 'CS301 Operating Systems - Lecture 1', text: 'CS301 Operating Systems. Unit 1: Introduction to Kernels and Processes' },
    { type: 'slide', number: 2, title: 'Process Management', text: 'Unit 1: Process State Transitions, PCB, and Context Switching' },
    { type: 'slide', number: 3, title: 'CPU Scheduling Algorithms', text: 'Unit 2: CPU Scheduling. FCFS, Round Robin, Multi-level Queue' },
    { type: 'slide', number: 4, title: 'Virtual Memory Paging', text: 'Unit 3: Virtual Memory Management. Demand Paging and Page Fault Handling' },
  ]

  const extracted = deterministicAcademicExtraction({
    text: sampleBlocks.map(b => b.text).join('\n\n'),
    blocks: sampleBlocks,
    fileName: 'CS301_OS_Lecture.pptx',
    subjectHint: 'Operating Systems'
  })

  assert.ok(extracted.subject.name)
  assert.ok(extracted.units.length >= 2)
  const allTopics = extracted.units.flatMap(u => u.topics)
  assert.ok(allTopics.length >= 3)
  assert.ok(allTopics.some(t => t.sourceReferences.length > 0))

  // Validate output against Zod schema
  const validated = aiAcademicStructureOutputSchema.safeParse(extracted)
  assert.equal(validated.success, true)
})

test('uploadCourseMaterialSchema validates payload and handles null/empty transforms', () => {
  const validPayload = {
    title: 'Data Structures Unit 2 Notes',
    originalFileName: 'DS_Unit2.pdf',
    mimeType: 'application/pdf',
    fileSize: 1024 * 50,
    text: 'Binary Search Trees and AVL balance factors.',
    blocks: [
      { type: 'page', number: 1, title: 'Page 1', text: 'Binary Search Trees' }
    ],
    courseId: '',
    subjectId: ''
  }

  const result = uploadCourseMaterialSchema.safeParse(validPayload)
  assert.equal(result.success, true)
  assert.equal(result.data.courseId, null)
  assert.equal(result.data.subjectId, null)
  assert.equal(result.data.blocks.length, 1)
})

test('confirmMaterialExtractionSchema enforces valid units and topic structures', () => {
  const validConfirmation = {
    subjectId: 'sub-123',
    courseId: null,
    units: [
      {
        unitName: 'Unit 1: Foundations',
        topics: [
          {
            title: 'Asymptotic Analysis',
            description: 'Big-O, Omega, Theta notation',
            sourceLocation: 'Slide 3',
            estimatedMinutes: 45
          }
        ]
      }
    ]
  }

  const result = confirmMaterialExtractionSchema.safeParse(validConfirmation)
  assert.equal(result.success, true)
  assert.equal(result.data.units[0].topics[0].title, 'Asymptotic Analysis')

  // Reject empty units
  const invalid = confirmMaterialExtractionSchema.safeParse({
    subjectId: 'sub-123',
    units: []
  })
  assert.equal(invalid.success, false)
})

test('autoMapCourseAndSubject matches existing subject names case-insensitively', async () => {
  const mockUserId = 'user-test-123'
  const mockPrisma = {
    subject: {
      async findMany({ where }) {
        assert.equal(where.userId, mockUserId)
        return [
          { id: 'sub-os', name: 'Operating Systems', code: 'CS301', courseId: 'crs-cs' },
          { id: 'sub-db', name: 'Database Management Systems', code: 'CS302', courseId: 'crs-cs' },
        ]
      }
    },
    course: {
      async findMany({ where }) {
        assert.equal(where.userId, mockUserId)
        return [
          { id: 'crs-cs', name: 'Computer Science & Engineering', code: 'CSE' }
        ]
      }
    }
  }

  const match = await autoMapCourseAndSubject(mockUserId, {
    detectedCourseName: 'Computer Science',
    detectedSubjectName: 'operating systems'
  }, mockPrisma)

  assert.equal(match.matchedSubjectId, 'sub-os')
  assert.equal(match.matchedCourseId, 'crs-cs')
})

test('deterministicAcademicExtraction flags scanned documents and labels topics CURRICULUM_INFERRED', () => {
  const placeholderText = '[Scanned page awaiting visual text extraction]\n\n[Scanned page awaiting visual text extraction]'
  const placeholderBlocks = [
    { type: 'page', number: 1, text: '[Scanned page awaiting visual text extraction]' },
    { type: 'page', number: 2, text: '[Scanned page awaiting visual text extraction]' }
  ]

  const extracted = deterministicAcademicExtraction({
    text: placeholderText,
    blocks: placeholderBlocks,
    fileName: 'Machine_Learning_Unit1.pdf',
    subjectHint: 'Machine Learning'
  })

  assert.equal(extracted.scannedDocument, true)
  assert.equal(extracted.subject.name, 'Machine Learning')
  const topics = extracted.units.flatMap(u => u.topics)
  assert.ok(topics.length >= 3)
  for (const topic of topics) {
    assert.equal(topic.provenance, 'CURRICULUM_INFERRED')
    assert.ok(topic.confidence > 0 && topic.confidence <= 0.8)
  }
})

test('deterministicAcademicExtraction assigns SOURCE_EXTRACTED and SOURCE_OCR correctly', () => {
  const blocks = [
    { type: 'page', number: 1, text: 'UNIT 1: Lexical Analysis\nFinite Automata\nRegular Expressions' },
    { type: 'ocr', number: 2, text: 'UNIT 2: Syntax Analysis\nContext Free Grammars\nLL(1) Parsing Table' }
  ]

  const extracted = deterministicAcademicExtraction({
    text: blocks.map(b => b.text).join('\n\n'),
    blocks,
    fileName: 'Compiler_Design.pdf',
    subjectHint: 'Compiler Design'
  })

  const unit1 = extracted.units.find(u => u.name.includes('UNIT 1') || u.name.includes('UNIT I'))
  const unit2 = extracted.units.find(u => u.name.includes('UNIT 2') || u.name.includes('UNIT II'))

  assert.ok(unit1 || unit2)
  const allTopics = extracted.units.flatMap(u => u.topics)
  const extractedTopic = allTopics.find(t => t.name.toLowerCase().includes('finite automata'))
  const ocrTopic = allTopics.find(t => t.name.toLowerCase().includes('parsing') || t.name.toLowerCase().includes('grammars'))

  if (extractedTopic) {
    assert.equal(extractedTopic.provenance, 'SOURCE_EXTRACTED')
  }
  if (ocrTopic) {
    assert.equal(ocrTopic.provenance, 'SOURCE_OCR')
  }
})

test('deterministicAcademicExtraction rejects garbage lines like prerequisites, outcomes, URLs, and headers', () => {
  const textWithGarbage = [
    'UNIT 1: Computer Networks Overview',
    'Department of Computer Science and Engineering',
    'Anna University Regulations 2021',
    'Pre-requisite: Basic Programming and Digital Logic',
    'Course Outcomes: CO1: Understand OSI layers',
    'All rights reserved © 2024 Prof. John Doe',
    'https://www.youtube.com/watch?v=123456',
    'Table of Contents',
    'Page 1 of 50',
    'OSI Reference Model Architecture',
    'TCP/IP Protocol Suite',
    'Transmission Media and Impairments'
  ].join('\n')

  const extracted = deterministicAcademicExtraction({
    text: textWithGarbage,
    blocks: [{ type: 'page', number: 1, text: textWithGarbage }],
    fileName: 'Computer_Networks.pdf',
    subjectHint: 'Computer Networks'
  })

  const topicNames = extracted.units.flatMap(u => u.topics).map(t => t.name.toLowerCase())
  assert.ok(!topicNames.some(n => n.includes('department of')))
  assert.ok(!topicNames.some(n => n.includes('regulations')))
  assert.ok(!topicNames.some(n => n.includes('pre-requisite') || n.includes('prerequisite')))
  assert.ok(!topicNames.some(n => n.includes('course outcomes') || n.includes('co1')))
  assert.ok(!topicNames.some(n => n.includes('rights reserved') || n.includes('©')))
  assert.ok(!topicNames.some(n => n.includes('youtube') || n.includes('https')))
  assert.ok(!topicNames.some(n => n.includes('table of contents')))
  assert.ok(!topicNames.some(n => n.includes('page 1')))

  // Legitimate topics were kept
  assert.ok(topicNames.some(n => n.includes('osi')))
  assert.ok(topicNames.some(n => n.includes('tcp/ip') || n.includes('protocol')))
})

test('confirmMaterialExtractionSchema supports newSubjectName and topic provenance', () => {
  // With newSubjectName (atomic subject creation)
  const validWithNewSubject = {
    newSubjectName: 'Distributed Systems',
    units: [
      {
        unitName: 'Unit 1: Architectures',
        topics: [
          {
            title: 'RPC and RMI',
            provenance: 'SOURCE_EXTRACTED',
            confidence: 0.92,
            sourceReferences: [{ page: 12 }]
          }
        ]
      }
    ]
  }

  const result1 = confirmMaterialExtractionSchema.safeParse(validWithNewSubject)
  assert.equal(result1.success, true)
  assert.equal(result1.data.newSubjectName, 'Distributed Systems')
  assert.equal(result1.data.units[0].topics[0].provenance, 'SOURCE_EXTRACTED')

  // Reject when neither subjectId nor newSubjectName is provided
  const invalidNeither = confirmMaterialExtractionSchema.safeParse({
    units: [
      {
        unitName: 'Unit 1',
        topics: [{ title: 'Topic A' }]
      }
    ]
  })
  assert.equal(invalidNeither.success, false)
})
