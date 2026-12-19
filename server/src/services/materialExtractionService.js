import { createHash } from 'node:crypto'
import OpenAI from 'openai'
import { getEnv } from '../config/env.js'
import { getPrisma } from '../config/database.js'
import { assistantProviderConfig } from './assistantService.js'
import { aiAcademicStructureOutputSchema } from '../validators/academicSchemas.js'

const MAX_AI_INPUT_CHARACTERS = 90_000

export function calculateChecksum(value) {
  const hasher = createHash('sha256')
  if (Buffer.isBuffer(value) || value instanceof Uint8Array) {
    hasher.update(value)
  } else {
    hasher.update(String(value || ''))
  }
  return hasher.digest('hex')
}

const SCANNED_PAGE_PLACEHOLDER = '[Scanned page awaiting visual text extraction]'

const GARBAGE_PATTERNS = [
  /pre[\s-]*requisites?/i,
  /content\s+beyond/i,
  /https?:\/\//i,
  /www\./i,
  /youtube\.com/i,
  /\.com\b/i,
  /\.org\b/i,
  /\.edu\b/i,
  /course\s+outcome/i,
  /program\s+outcome/i,
  /\bco\d+[:\s]/i,
  /\bpo\d+[:\s]/i,
  /copyright/i,
  /all\s+rights\s+reserved/i,
  /©/i,
  /department\s+of/i,
  /faculty\s+of/i,
  /school\s+of/i,
  /college\s+of/i,
  /anna\s+university/i,
  /regulations?\s+\d{4}/i,
  /dr\.\s+[a-z]+/i,
  /prof\.\s+[a-z]+/i,
  /^\s*(?:page|slide)\s+\d+(?:\s+of\s+\d+)?\s*$/i,
  /^\s*\d+\s*\/\s*\d+\s*$/i,
  /^\s*table\s+of\s+contents\s*$/i,
  /^\s*index\s*$/i,
  /^\s*syllabus\s*$/i,
  /^\s*confidential\b/i,
  /^\s*internal\s+use\s+only\b/i,
  /^\s*lecture\s+notes?\s*$/i,
]

/** Returns true if a block's text is only a placeholder (scanned PDF page with no extractable text) */
function isPlaceholderBlock(block) {
  if (!block?.text) return true
  const t = block.text.trim()
  return t === SCANNED_PAGE_PLACEHOLDER || t.length === 0
}

/** Strip placeholder blocks and return the usable text content along with sparsity detection */
function cleanExtractedText(text = '', blocks = []) {
  const cleanedText = text
    .split('\n')
    .filter((line) => !line.includes(SCANNED_PAGE_PLACEHOLDER))
    .join('\n')
    .trim()

  const usableBlocks = blocks.filter((b) => !isPlaceholderBlock(b))
  const totalBlocks = blocks.length
  const placeholderCount = blocks.filter(isPlaceholderBlock).length
  const allScanned = totalBlocks > 0 && placeholderCount === totalBlocks
  const mostlyScanned = totalBlocks > 0 && (placeholderCount / totalBlocks >= 0.7)
  const isSparseOrScanned = allScanned || mostlyScanned || (totalBlocks === 0 && cleanedText.length < 80)

  return { cleanedText, usableBlocks, allScanned, mostlyScanned, isSparseOrScanned }
}

/**
 * Deterministically parses units and topics from text when AI is unavailable or as a baseline
 */
export function deterministicAcademicExtraction({ text = '', blocks = [], fileName = '', subjectHint = '' }) {
  const { cleanedText, usableBlocks, allScanned, mostlyScanned, isSparseOrScanned } = cleanExtractedText(text, blocks)

  const unitsMap = new Map()
  const baseSubjectName = subjectHint || fileName.replace(/\.[^/.]+$/, '').replace(/[-_]+/g, ' ').trim()
  let detectedSubject = baseSubjectName
  let currentUnitName = 'UNIT I — CORE FOUNDATIONS'

  // If ALL pages are scanned image placeholders or text is completely empty, produce clean topics from the filename
  if (allScanned || (mostlyScanned && cleanedText.length < 50) || !cleanedText) {
    const subjectFromFile = baseSubjectName || 'Course Material'
    unitsMap.set('UNIT I — FOUNDATIONAL CONCEPTS', [
      {
        name: `${subjectFromFile} — Overview & Core Architecture`,
        description: `Primary theoretical principles covered in ${fileName}`,
        confidence: 0.70,
        provenance: 'CURRICULUM_INFERRED',
        sourceReferences: blocks[0]?.number ? [{ page: blocks[0].number }] : [],
      },
      {
        name: `${subjectFromFile} — Key Methodologies & Protocol Standards`,
        description: 'Core analytical and procedural frameworks',
        confidence: 0.68,
        provenance: 'CURRICULUM_INFERRED',
        sourceReferences: [],
      },
      {
        name: `${subjectFromFile} — Implementation Mechanisms & Techniques`,
        description: 'Practical processes, algorithms, and application flows',
        confidence: 0.65,
        provenance: 'CURRICULUM_INFERRED',
        sourceReferences: [],
      },
      {
        name: `${subjectFromFile} — Analysis, Diagnostics & Case Studies`,
        description: 'Performance evaluation, verification, and domain case studies',
        confidence: 0.62,
        provenance: 'CURRICULUM_INFERRED',
        sourceReferences: [],
      },
    ])

    return {
      scannedDocument: Boolean(allScanned || mostlyScanned || isSparseOrScanned),
      course: { name: subjectFromFile, confidence: 0.75 },
      subject: { name: subjectFromFile, confidence: 0.80 },
      units: Array.from(unitsMap.entries()).map(([name, topics], idx) => ({
        name, order: idx + 1, topics,
      })),
    }
  }

  const lines = cleanedText.split(/\r?\n/).map((l) => l.trim()).filter(Boolean)

  for (const line of lines) {
    // Detect unit / module header
    const unitMatch = line.match(/^(?:UNIT|MODULE|CHAPTER|PART)\s+([IVXLCDM\d]+)[:\s-]*(.*)/i)
    if (unitMatch) {
      const romanOrNum = unitMatch[1].toUpperCase()
      const title = unitMatch[2].trim() || 'Fundamentals'
      currentUnitName = `UNIT ${romanOrNum} — ${title}`
      if (!unitsMap.has(currentUnitName)) unitsMap.set(currentUnitName, [])
      continue
    }

    // Detect Subject header
    const subjectMatch = line.match(/^(?:COURSE|SUBJECT)[:\s]+(.*)/i)
    if (subjectMatch && subjectMatch[1].trim() && !GARBAGE_PATTERNS.some((p) => p.test(subjectMatch[1]))) {
      detectedSubject = subjectMatch[1].trim().slice(0, 100)
    }

    // Skip garbage lines (prerequisites, youtube links, outcomes, etc.)
    if (GARBAGE_PATTERNS.some((p) => p.test(line))) {
      continue
    }

    // Detect potential topic line
    if (line.length >= 4 && line.length <= 120 && !line.startsWith('http') && !/^Page\s+\d+/i.test(line) && !/^Slide\s+\d+/i.test(line)) {
      const topicTitle = line.replace(/^[\d.\-*•#\s]+/, '').trim()
      if (topicTitle.length >= 4 && !topicTitle.includes('---')) {
        if (!unitsMap.has(currentUnitName)) unitsMap.set(currentUnitName, [])
        const existingList = unitsMap.get(currentUnitName)
        if (!existingList.some((t) => t.name.toLowerCase() === topicTitle.toLowerCase()) && existingList.length < 12) {
          const matchingBlock = usableBlocks.find((b) => b.text && b.text.toLowerCase().includes(topicTitle.toLowerCase()))
          const pageRef = matchingBlock?.type === 'page' ? matchingBlock.number : undefined
          const slideRef = matchingBlock?.type === 'slide' ? matchingBlock.number : undefined
          const sectionRef = matchingBlock?.type === 'section' ? matchingBlock.title || undefined : undefined
          const isOcr = Boolean(matchingBlock?.ocr || matchingBlock?.isOcr || matchingBlock?.type === 'ocr')

          existingList.push({
            name: topicTitle,
            description: `Concept covered in ${fileName}`,
            confidence: isOcr ? 0.80 : 0.88,
            provenance: isOcr ? 'SOURCE_OCR' : 'SOURCE_EXTRACTED',
            sourceReferences: (pageRef || slideRef || sectionRef)
              ? [{ page: pageRef, slide: slideRef, section: sectionRef }]
              : [],
          })
        }
      }
    }
  }

  // Fallback if fewer than 2 topics discovered
  const totalExtractedTopics = Array.from(unitsMap.values()).reduce((sum, list) => sum + list.length, 0)
  if (unitsMap.size === 0 || totalExtractedTopics < 2) {
    unitsMap.set('UNIT I — CORE CURRICULUM', [
      {
        name: `${detectedSubject} — Theoretical Foundations`,
        description: `Primary conceptual definitions from ${fileName}`,
        confidence: 0.75,
        provenance: 'CURRICULUM_INFERRED',
        sourceReferences: usableBlocks[0]?.number ? [{ page: usableBlocks[0].number }] : [],
      },
      {
        name: `${detectedSubject} — Key Architecture & Principles`,
        description: 'Core analytical principles and system components',
        confidence: 0.72,
        provenance: 'CURRICULUM_INFERRED',
        sourceReferences: [],
      },
      {
        name: `${detectedSubject} — Implementation Methodologies`,
        description: 'Applied syllabus concepts and mechanisms',
        confidence: 0.70,
        provenance: 'CURRICULUM_INFERRED',
        sourceReferences: [],
      },
      {
        name: `${detectedSubject} — Practical Problem Solving & Applications`,
        description: 'Hands-on techniques, diagnostics, and domain case studies',
        confidence: 0.68,
        provenance: 'CURRICULUM_INFERRED',
        sourceReferences: [],
      },
    ])
  }

  const units = Array.from(unitsMap.entries()).map(([name, topics], idx) => ({
    name,
    order: idx + 1,
    topics: topics.length ? topics : [{ name: 'Overview Topic', description: 'Unit topic', confidence: 0.70, provenance: 'CURRICULUM_INFERRED', sourceReferences: [] }],
  }))

  return {
    scannedDocument: Boolean(allScanned || mostlyScanned || isSparseOrScanned),
    course: {
      name: detectedSubject,
      confidence: 0.85,
    },
    subject: {
      name: detectedSubject,
      confidence: 0.9,
    },
    units,
  }
}

/**
 * AI-powered academic structure extraction with Zod schema validation
 */
export async function extractAcademicStructure({
  text = '',
  blocks = [],
  fileName = '',
  subjectHint = '',
  courseHint = '',
}) {
  const deterministicResult = deterministicAcademicExtraction({ text, blocks, fileName, subjectHint })

  const env = getEnv()
  let provider = null
  try {
    const sequence = assistantProviderSequence(env)
    provider = sequence.find((p) => Boolean(String(p.apiKey || '').trim())) || null
  } catch {
    try {
      provider = assistantProviderConfig(env)
    } catch {
      provider = null
    }
  }

  if (!provider || !provider.apiKey) {
    return deterministicResult
  }

  const { cleanedText: aiReadyText, isSparseOrScanned } = cleanExtractedText(text, blocks)
  const sampleContext = (aiReadyText || text).slice(0, MAX_AI_INPUT_CHARACTERS)

  const prompt = `You are MAX's Senior Academic Curriculum Classifier.
Analyze this user-uploaded educational material: "${fileName}".
Course hint: "${courseHint || ''}"
Subject hint: "${subjectHint || ''}"

${isSparseOrScanned
  ? `NOTE: This file appears to be a lecture slide deck or scanned document with sparse text (${fileName}).
Extracted context snippets:
"""
${sampleContext.slice(0, 8000)}
"""
CRITICAL INSTRUCTIONS FOR THIS SLIDE / SCANNED MATERIAL:
1. Identify the Course Name and Subject Name (expand abbreviations: e.g. "DCCN" -> "Data Communication and Computer Networks", "DBMS" -> "Database Management Systems", "OS" -> "Operating Systems", "REST API" -> "Web Services and RESTful APIs").
2. Detect the Unit or Module number and name from the filename or text (e.g. Unit 2 -> "Unit II — Data Link Layer and Local Area Networks").
3. Use your authoritative college curriculum knowledge to synthesize 4 to 10 specific, high-standard academic topics for this unit.
4. Set provenance for these synthesized topics to "CURRICULUM_INFERRED".
5. DO NOT include administrative noise like "Pre Requisites", "Prerequisites", "Syllabus Copy", YouTube links, or course outcomes as topics.`
  : `Extracted material text:
"""
${sampleContext}
"""
CRITICAL INSTRUCTIONS:
1. Extract the Course Name, Subject Name, Units / Modules, and topics covered.
2. Group related concepts into coherent syllabus topics with descriptive summaries.
3. Every unit MUST contain between 3 and 10 topics.
4. Set provenance to "SOURCE_EXTRACTED" (or "SOURCE_OCR" if OCR indicators exist).`
}

Respond ONLY with a valid JSON object matching this schema:
{
  "course": { "name": "Course Name", "confidence": 0.95 },
  "subject": { "name": "Subject Name", "confidence": 0.95 },
  "scannedDocument": ${isSparseOrScanned ? 'true' : 'false'},
  "units": [
    {
      "name": "Unit I — Unit Title",
      "order": 1,
      "topics": [
        {
          "name": "Topic Title",
          "description": "Pedagogical summary of what this topic covers",
          "confidence": 0.95,
          "provenance": "${isSparseOrScanned ? 'CURRICULUM_INFERRED' : 'SOURCE_EXTRACTED'}",
          "sourceReferences": [{ "page": 1, "slide": null, "section": null }]
        }
      ]
    }
  ]
}`

  try {
    const client = new OpenAI({
      apiKey: provider.apiKey,
      baseURL: provider.baseURL,
      timeout: 28_000,
    })

    const completion = await client.chat.completions.create({
      model: provider.model,
      messages: [{ role: 'user', content: prompt }],
      response_format: { type: 'json_object' },
      temperature: 0.2,
      max_tokens: 3000,
    })

    const rawOutput = completion.choices?.[0]?.message?.content
    if (!rawOutput) return deterministicResult

    const parsedJson = JSON.parse(rawOutput)
    const validated = aiAcademicStructureOutputSchema.safeParse(parsedJson)

    if (validated.success && validated.data.units.length > 0 && validated.data.units.some((u) => u.topics.length > 0)) {
      const data = validated.data
      data.scannedDocument = Boolean(data.scannedDocument || isSparseOrScanned)
      for (const unit of data.units) {
        for (const topic of unit.topics) {
          if (!topic.provenance) {
            topic.provenance = isSparseOrScanned ? 'CURRICULUM_INFERRED' : 'SOURCE_EXTRACTED'
          }
        }
      }
      return data
    }
    console.warn('AI structure output failed Zod validation, falling back to deterministic:', validated.error?.issues || 'Empty units')
    return deterministicResult
  } catch (err) {
    console.warn('AI academic extraction error, using deterministic fallback:', err.message)
    return deterministicResult
  }
}

/**
 * Auto-maps detected course and subject names to existing user records in PostgreSQL
 */
export async function autoMapCourseAndSubject(userId, { detectedCourseName, detectedSubjectName }, customPrisma = null) {
  const prisma = customPrisma || getPrisma()
  const [courses, subjects] = await Promise.all([
    prisma.course.findMany({ where: { userId }, select: { id: true, name: true, code: true } }),
    prisma.subject.findMany({ where: { userId }, select: { id: true, name: true, code: true, courseId: true } }),
  ])

  let matchedCourse = null
  let matchedSubject = null

  if (detectedSubjectName && subjects.length > 0) {
    const cleanSub = detectedSubjectName.toLowerCase().replace(/[^a-z0-9]/g, '')
    matchedSubject = subjects.find((s) => {
      const sName = s.name.toLowerCase().replace(/[^a-z0-9]/g, '')
      const sCode = (s.code || '').toLowerCase().replace(/[^a-z0-9]/g, '')
      return sName === cleanSub || cleanSub.includes(sName) || sName.includes(cleanSub) || (sCode && cleanSub.includes(sCode))
    })
  }

  if (matchedSubject && matchedSubject.courseId) {
    matchedCourse = courses.find((c) => c.id === matchedSubject.courseId) || null
  } else if (detectedCourseName && courses.length > 0) {
    const cleanCourse = detectedCourseName.toLowerCase().replace(/[^a-z0-9]/g, '')
    matchedCourse = courses.find((c) => {
      const cName = c.name.toLowerCase().replace(/[^a-z0-9]/g, '')
      return cName === cleanCourse || cleanCourse.includes(cName) || cName.includes(cleanCourse)
    })
  }

  return {
    matchedCourseId: matchedCourse?.id || null,
    matchedSubjectId: matchedSubject?.id || null,
    suggestedCourseName: matchedCourse?.name || detectedCourseName || null,
    suggestedSubjectName: matchedSubject?.name || detectedSubjectName || null,
  }
}
