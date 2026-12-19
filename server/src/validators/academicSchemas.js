import { z } from 'zod'
import { idParamsSchema, optionalTrimmed, dateKeySchema } from './commonSchemas.js'

// --- Academic Profile ---
export const updateAcademicProfileSchema = z.object({
  collegeName: z.string().trim().max(180).optional().nullable(),
  degree: z.string().trim().max(100).optional().nullable(),
  department: z.string().trim().max(100).optional().nullable(),
  year: z.string().trim().max(50).optional().nullable(),
  semester: z.string().trim().max(50).optional().nullable(),
  academicYear: z.string().trim().max(50).optional().nullable(),
  section: z.string().trim().max(50).optional().nullable(),
  batch: z.string().trim().max(50).optional().nullable()
}).strict()

// --- Course ---
export const createCourseSchema = z.object({
  name: z.string().trim().min(1).max(150),
  code: z.string().trim().max(50).optional().nullable(),
  credits: z.number().int().min(0).max(30).default(3),
  courseType: z.enum(['THEORY', 'LAB', 'LAB_INTEGRATED', 'PROJECT', 'ELECTIVE', 'NON_CREDIT', 'OTHER']).default('THEORY'),
  faculty: z.string().trim().max(150).optional().nullable(),
  semester: z.string().trim().max(50).optional().nullable(),
  description: z.string().trim().max(1000).optional().nullable(),
  status: z.enum(['ACTIVE', 'ARCHIVED']).default('ACTIVE'),
  color: z.string().trim().max(50).optional().nullable()
}).strict()

export const updateCourseSchema = createCourseSchema.partial().refine(
  (val) => Object.keys(val).length > 0, 'Provide at least one change'
)

// --- Subject ---
export const createSubjectSchema = z.object({
  name: z.string().trim().min(1).max(150),
  code: z.string().trim().max(50).optional().nullable(),
  color: z.string().trim().max(50).optional().nullable(),
  semester: z.string().trim().max(80).optional().nullable(),
  priority: z.enum(['LOW', 'MEDIUM', 'HIGH']).default('MEDIUM'),
  credits: z.number().int().min(0).max(30).default(3),
  faculty: z.string().trim().max(150).optional().nullable(),
  description: z.string().trim().max(1000).optional().nullable(),
  difficulty: z.number().min(0).max(100).default(50),
  status: z.enum(['ACTIVE', 'ARCHIVED']).default('ACTIVE'),
  courseId: z.string().trim().max(120).optional().nullable().transform((v) => v || null)
}).strict()

export const updateSubjectSchema = createSubjectSchema.partial().refine(
  (val) => Object.keys(val).length > 0, 'Provide at least one change'
)

// --- Exam ---
export const createExamSchema = z.object({
  title: z.string().trim().min(1).max(150),
  subjectId: z.string().trim().min(1).max(120),
  examDate: z.string().datetime({ offset: true }),
  totalMarks: z.number().positive().optional().nullable(),
  targetMarks: z.number().positive().optional().nullable(),
  notes: z.string().trim().max(1000).optional().nullable()
}).strict()

export const updateExamSchema = createExamSchema.partial().refine(
  (val) => Object.keys(val).length > 0, 'Provide at least one change'
)

// --- Syllabus Topic ---
export const createSyllabusTopicSchema = z.object({
  unit: z.string().trim().max(150).optional().nullable(),
  title: z.string().trim().min(1).max(250),
  description: z.string().trim().max(1000).optional().nullable(),
  completed: z.boolean().default(false),
  weightage: z.number().int().min(1).max(5).default(1),
  difficulty: z.number().min(0).max(100).default(50),
  estimatedMinutes: z.number().int().min(5).max(600).default(45),
  topicOrder: z.number().int().default(0),
  subtopics: z.any().optional().nullable(),
  subjectId: z.string().trim().min(1).max(120)
}).strict()

export const updateSyllabusTopicSchema = createSyllabusTopicSchema.partial().refine(
  (val) => Object.keys(val).length > 0, 'Provide at least one change'
)

// --- Syllabus Extraction & Confirmation ---
export const extractSyllabusSchema = z.object({
  documentId: z.string().trim().min(1).max(120).optional().nullable().transform((v) => v || null),
  text: z.string().trim().max(100000).optional().nullable(),
  subjectName: z.string().trim().max(150).optional().nullable()
}).refine((data) => data.documentId || data.text, 'Provide either a documentId or text for syllabus extraction')

export const confirmSyllabusSchema = z.object({
  subjectId: z.string().trim().min(1).max(120),
  units: z.array(z.object({
    unitName: z.string().trim().min(1).max(150),
    topics: z.array(z.object({
      title: z.string().trim().min(1).max(250),
      description: z.string().trim().max(1000).optional().nullable(),
      estimatedMinutes: z.number().int().min(5).max(600).optional().nullable()
    })).min(1)
  })).min(1)
}).strict()

// --- Course Material & Intelligence ---
export const extractedSourceBlockSchema = z.object({
  type: z.enum(['page', 'slide', 'section', 'paragraph']).default('page'),
  number: z.number().int().min(1).optional().nullable(),
  title: z.string().trim().max(250).optional().nullable(),
  text: z.string().trim().min(1)
})

export const uploadCourseMaterialSchema = z.object({
  title: z.string().trim().min(1).max(180),
  originalFileName: z.string().trim().min(1).max(255),
  mimeType: z.string().trim().min(1).max(120),
  fileSize: z.number().int().min(1).max(100 * 1024 * 1024),
  checksum: z.string().trim().max(64).optional().nullable(),
  courseId: z.string().trim().max(120).optional().nullable().transform((v) => v || null),
  subjectId: z.string().trim().max(120).optional().nullable().transform((v) => v || null),
  unit: z.string().trim().max(150).optional().nullable(),
  text: z.string().trim().min(1).max(3_000_000),
  blocks: z.array(extractedSourceBlockSchema).optional().default([]),
  autoClassify: z.boolean().default(true)
}).strict()

export const TopicProvenance = z.enum([
  'SOURCE_EXTRACTED',
  'SOURCE_OCR',
  'CURRICULUM_INFERRED',
  'USER_CONFIRMED'
])

export const aiAcademicStructureOutputSchema = z.object({
  course: z.object({
    name: z.string().trim().min(1).max(150),
    code: z.string().trim().max(50).optional().nullable(),
    confidence: z.number().min(0).max(1).default(0.9)
  }).optional().nullable(),
  subject: z.object({
    name: z.string().trim().min(1).max(150),
    code: z.string().trim().max(50).optional().nullable(),
    confidence: z.number().min(0).max(1).default(0.9)
  }),
  scannedDocument: z.boolean().optional(),
  units: z.array(z.object({
    name: z.string().trim().min(1).max(150),
    order: z.number().int().min(1).default(1),
    topics: z.array(z.object({
      name: z.string().trim().min(1).max(250),
      description: z.string().trim().max(1000).optional().nullable(),
      confidence: z.number().min(0).max(1).default(0.9),
      provenance: TopicProvenance.default('SOURCE_EXTRACTED'),
      sourceReferences: z.array(z.object({
        page: z.number().int().optional().nullable(),
        slide: z.number().int().optional().nullable(),
        section: z.string().trim().max(150).optional().nullable()
      })).optional().default([])
    })).min(1)
  })).min(1)
})

export const confirmMaterialExtractionSchema = z.object({
  courseId: z.string().trim().max(120).optional().nullable().transform((v) => v || null),
  subjectId: z.string().trim().max(120).optional().nullable().transform((v) => v || null),
  newSubjectName: z.string().trim().max(150).optional().nullable(),
  units: z.array(z.object({
    unitName: z.string().trim().min(1).max(150),
    topics: z.array(z.object({
      title: z.string().trim().min(1).max(250),
      description: z.string().trim().max(1000).optional().nullable(),
      sourceLocation: z.string().trim().max(200).optional().nullable(),
      provenance: TopicProvenance.optional().default('USER_CONFIRMED'),
      confidence: z.number().min(0).max(1).optional().default(0.9),
      estimatedMinutes: z.number().int().min(5).max(600).optional().nullable(),
      sourceReferences: z.array(z.object({
        page: z.number().int().optional().nullable(),
        slide: z.number().int().optional().nullable(),
        section: z.string().trim().max(150).optional().nullable()
      })).optional().default([])
    })).min(1)
  })).min(1)
}).strict().refine(
  (data) => (data.subjectId && data.subjectId !== '__new__') || (data.newSubjectName && data.newSubjectName.trim().length > 0),
  { message: 'Either an existing subjectId or newSubjectName must be provided', path: ['subjectId'] }
)

export const createCourseMaterialSchema = z.object({
  title: z.string().trim().min(1).max(180),
  originalFileName: z.string().trim().max(255).optional().nullable(),
  mimeType: z.string().trim().max(120).optional().nullable(),
  fileSize: z.number().int().optional().nullable(),
  type: z.enum(['UPLOAD', 'URL', 'DOCUMENT', 'NOTE', 'EXTERNAL_COURSE_RESOURCE']).default('DOCUMENT'),
  url: z.string().trim().max(2000).optional().nullable(),
  notes: z.string().trim().max(2000).optional().nullable(),
  unit: z.string().trim().max(150).optional().nullable(),
  courseId: z.string().trim().max(120).optional().nullable().transform((v) => v || null),
  subjectId: z.string().trim().max(120).optional().nullable().transform((v) => v || null),
  topicId: z.string().trim().max(120).optional().nullable().transform((v) => v || null),
  documentId: z.string().trim().max(120).optional().nullable().transform((v) => v || null)
}).strict()

export const updateCourseMaterialSchema = createCourseMaterialSchema.partial().refine(
  (val) => Object.keys(val).length > 0, 'Provide at least one change'
)

// --- Study Session ---
export const createStudySessionSchema = z.object({
  title: z.string().trim().max(150).optional().nullable(),
  subjectId: z.string().trim().min(1).max(120),
  courseId: z.string().trim().max(120).optional().nullable(),
  topicId: z.string().trim().max(120).optional().nullable(),
  startedAt: z.string().datetime({ offset: true }),
  endedAt: z.string().datetime({ offset: true }),
  sessionType: z.enum(['LEARNING', 'PRACTICE', 'REVISION', 'MOCK_TEST', 'REVIEW', 'BREAK']).default('LEARNING'),
  source: z.string().trim().max(50).default('MANUAL'),
  notes: z.string().trim().max(1000).optional().nullable()
}).strict()

export const updateStudySessionSchema = createStudySessionSchema.partial().refine(
  (val) => Object.keys(val).length > 0, 'Provide at least one change'
)

// --- Daily Goal ---
export const createDailyGoalSchema = z.object({
  title: z.string().trim().min(1).max(150),
  date: dateKeySchema,
  category: z.string().trim().min(1).max(50).default('Academic'),
  priority: z.enum(['LOW', 'MEDIUM', 'HIGH']).default('MEDIUM'),
  completed: z.boolean().default(false)
}).strict()

export const updateDailyGoalSchema = createDailyGoalSchema.partial().refine(
  (val) => Object.keys(val).length > 0, 'Provide at least one change'
)

// --- Analysis Requests ---
export const analysisQuerySchema = z.object({
  period: z.enum(['today', 'week', 'month', 'semester', 'custom']).default('week'),
  customStart: dateKeySchema.optional(),
  customEnd: dateKeySchema.optional()
}).strict()

export const askAnalysisSchema = z.object({
  period: z.enum(['today', 'week', 'month', 'semester', 'custom']).default('week'),
  customStart: dateKeySchema.optional(),
  customEnd: dateKeySchema.optional(),
  question: z.string().trim().min(1).max(1000)
}).strict()
