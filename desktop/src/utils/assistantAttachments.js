export {
  MAX_PDF_OCR_PAGES,
  MAX_PDF_OCR_PAGE_BYTES,
  MAX_PDF_OCR_TOTAL_BYTES,
  MAX_TEXT_CHARACTERS,
  pdfPageNeedsOcr,
} from './pdfDocumentExtractor.js'
import { MAX_TEXT_CHARACTERS } from './pdfDocumentExtractor.js'

export const MAX_ASSISTANT_ATTACHMENTS = 4
export const MAX_TOTAL_ATTACHMENT_BYTES = 25 * 1024 * 1024
export const MAX_IMAGE_BYTES = 8 * 1024 * 1024
export const MAX_MEDIA_BYTES = 25 * 1024 * 1024
export const MAX_PDF_SOURCE_BYTES = 100 * 1024 * 1024
export const MAX_TEXT_SOURCE_BYTES = 25 * 1024 * 1024
export const MAX_VISION_IMAGE_DIMENSION = 3000
export const ASSISTANT_FILE_ACCEPT = [
  '.pdf', '.doc', '.docx', '.ppt', '.pptx', '.xlsx', '.txt', '.md', '.csv', '.json', '.js', '.jsx', '.ts', '.tsx', '.py', '.java', '.c', '.h', '.cpp', '.hpp',
  '.go', '.rs', '.sql', '.sh', '.ps1', '.rb', '.php', '.swift', '.kt', '.kts', '.html', '.css', '.xml', '.yaml', '.yml',
  '.toml', '.ini', '.log',
  'image/bmp', 'image/gif', 'image/jpeg', 'image/png', 'image/webp',
  'audio/flac', 'audio/mpeg', 'audio/mp4', 'audio/ogg', 'audio/wav', 'audio/webm',
  'video/mp4', 'video/mpeg', 'video/webm',
].join(',')

const textExtensions = new Set([
  'txt', 'md', 'csv', 'json', 'js', 'jsx', 'ts', 'tsx', 'py', 'java', 'c', 'h', 'cpp', 'hpp', 'go', 'rs', 'sql',
  'sh', 'ps1', 'rb', 'php', 'swift', 'kt', 'kts', 'html', 'css', 'xml', 'yaml', 'yml', 'toml', 'ini', 'log', 'pdf',
  'doc', 'docx', 'ppt', 'pptx', 'xlsx',
])
const imageTypes = new Set(['image/bmp', 'image/gif', 'image/jpeg', 'image/png', 'image/webp'])
const imageTypesRequiringConversion = new Set(['image/bmp', 'image/gif'])
const audioTypes = new Set([
  'audio/flac', 'audio/m4a', 'audio/mp4', 'audio/mpeg', 'audio/ogg', 'audio/wav', 'audio/webm',
])
const videoTypes = new Set(['video/mp4', 'video/mpeg', 'video/webm'])
const mimeByExtension = {
  doc: 'application/msword',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  ppt: 'application/vnd.ms-powerpoint',
  pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  flac: 'audio/flac',
  bmp: 'image/bmp',
  gif: 'image/gif',
  jpeg: 'image/jpeg',
  jpg: 'image/jpeg',
  m4a: 'audio/m4a',
  mp3: 'audio/mpeg',
  mp4: 'video/mp4',
  mpeg: 'video/mpeg',
  mpga: 'audio/mpeg',
  ogg: 'audio/ogg',
  png: 'image/png',
  wav: 'audio/wav',
  webp: 'image/webp',
  webm: 'video/webm',
}

function extensionOf(name = '') {
  return name.toLowerCase().split('.').pop() || ''
}

export function attachmentKind(file) {
  const extension = extensionOf(file?.name)
  if (textExtensions.has(extension)) return 'text'
  if (imageTypes.has(file?.type)) return 'image'
  if (audioTypes.has(file?.type)) return 'audio'
  if (videoTypes.has(file?.type)) return 'video'
  const fallbackType = mimeByExtension[extension]
  if (imageTypes.has(fallbackType)) return 'image'
  if (audioTypes.has(fallbackType)) return 'audio'
  if (videoTypes.has(fallbackType)) return 'video'
  return null
}

export function normalizedMimeType(file, kind = attachmentKind(file)) {
  if (extensionOf(file.name) === 'pdf') return 'application/pdf'
  if (kind === 'text') return file.type || 'text/plain'
  if (kind === 'image' && imageTypes.has(file.type)) return file.type
  if (kind === 'audio' && audioTypes.has(file.type)) return file.type
  if (kind === 'video' && videoTypes.has(file.type)) return file.type
  return mimeByExtension[extensionOf(file.name)] || 'application/octet-stream'
}

export function validateAssistantFile(file) {
  const kind = attachmentKind(file)
  if (!kind) {
    return 'Unsupported file. Use a text/code file, BMP, GIF, JPG, PNG, WebP, supported audio, MP4, MPEG, or WebM.'
  }
  if (!file.size) return 'The selected file is empty.'
  if (kind === 'image' && file.size > MAX_IMAGE_BYTES) return 'Images must be 8 MB or smaller.'
  if ((kind === 'audio' || kind === 'video') && file.size > MAX_MEDIA_BYTES) return 'Audio and video files must be 25 MB or smaller.'
  if (kind === 'text' && extensionOf(file.name) === 'pdf' && file.size > MAX_PDF_SOURCE_BYTES) {
    return 'PDF files must be 100 MB or smaller.'
  }
  if (kind === 'text' && extensionOf(file.name) !== 'pdf' && file.size > MAX_TEXT_SOURCE_BYTES) {
    return 'Text and code files must be 25 MB or smaller.'
  }
  return null
}

function readAsDataUrl(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result))
    reader.onerror = () => reject(new Error(`Could not read ${file.name}`))
    reader.readAsDataURL(file)
  })
}

async function prepareImageForVision(file, mimeType) {
  const bitmap = await createImageBitmap(file)
  try {
    const requiresConversion = imageTypesRequiringConversion.has(mimeType)
    const requiresResize = Math.max(bitmap.width, bitmap.height) > MAX_VISION_IMAGE_DIMENSION
    if (!requiresConversion && !requiresResize) return null
    const scale = Math.min(1, MAX_VISION_IMAGE_DIMENSION / Math.max(bitmap.width, bitmap.height))
    const canvas = document.createElement('canvas')
    canvas.width = Math.max(1, Math.round(bitmap.width * scale))
    canvas.height = Math.max(1, Math.round(bitmap.height * scale))
    const context = canvas.getContext('2d')
    if (!context) throw new Error(`Could not prepare ${file.name} for image analysis.`)
    context.imageSmoothingEnabled = true
    context.imageSmoothingQuality = 'high'
    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
    const outputType = requiresConversion ? 'image/png' : mimeType
    const blob = await new Promise((resolve) => canvas.toBlob(resolve, outputType, 0.94))
    if (!blob) throw new Error(`Could not prepare ${file.name} for image analysis.`)
    if (blob.size > MAX_IMAGE_BYTES) {
      throw new Error(`${file.name} is too large after image conversion. Use an image under 8 MB.`)
    }
    return {
      dataUrl: await readAsDataUrl(blob),
      mimeType: outputType,
      size: blob.size,
    }
  } finally {
    bitmap.close()
  }
}

async function extractPdfText(file, onProgress) {
  const { extractPdfDocument } = await import('./pdfDocumentExtractor.js')
  return extractPdfDocument(file, onProgress)
}

function boundedText(text) {
  const trimmed = text.trim()
  if (trimmed.length <= MAX_TEXT_CHARACTERS) return trimmed
  const notice = '\n\n[The document was longer than the document-library reading limit and was safely truncated.]'
  return `${trimmed.slice(0, MAX_TEXT_CHARACTERS - notice.length)}${notice}`
}

async function extractOfficeDocumentText(file) {
  const ext = extensionOf(file.name)
  const buffer = new Uint8Array(await file.arrayBuffer())

  if (ext === 'docx' || ext === 'pptx' || ext === 'xlsx') {
    const textParts = []
    const blocks = []
    let offset = 0
    const tagPattern = ext === 'docx'
      ? /<w:t[^>]*>([\s\S]*?)<\/w:t>/gi
      : ext === 'pptx'
        ? /<a:t[^>]*>([\s\S]*?)<\/a:t>/gi
        : /<(?:t|v)[^>]*>([\s\S]*?)<\/(?:t|v)>/gi

    while (offset < buffer.length - 30) {
      if (buffer[offset] === 0x50 && buffer[offset + 1] === 0x4b && buffer[offset + 2] === 0x03 && buffer[offset + 3] === 0x04) {
        const compression = buffer[offset + 8] | (buffer[offset + 9] << 8)
        const compressedSize = buffer[offset + 18] | (buffer[offset + 19] << 8) | (buffer[offset + 20] << 16) | (buffer[offset + 21] << 24)
        const fileNameLen = buffer[offset + 26] | (buffer[offset + 27] << 8)
        const extraLen = buffer[offset + 28] | (buffer[offset + 29] << 8)
        const fileName = new TextDecoder().decode(buffer.subarray(offset + 30, offset + 30 + fileNameLen))
        const dataStart = offset + 30 + fileNameLen + extraLen

        const slideMatch = ext === 'pptx' ? fileName.match(/ppt\/slides\/slide(\d+)\.xml$/i) : null
        const sheetMatch = ext === 'xlsx' ? fileName.match(/xl\/(?:worksheets\/sheet(\d+)|sharedStrings)\.xml$/i) : null
        const isDocxMain = ext === 'docx' && /word\/document\.xml$/i.test(fileName)

        if (slideMatch || sheetMatch || isDocxMain) {
          const compressedData = buffer.subarray(dataStart, dataStart + compressedSize)
          let xmlString = ''
          if (compression === 0) {
            xmlString = new TextDecoder().decode(compressedData)
          } else if (compression === 8 && typeof DecompressionStream !== 'undefined') {
            try {
              const ds = new DecompressionStream('deflate-raw')
              const writer = ds.writable.getWriter()
              writer.write(compressedData)
              writer.close()
              const response = new Response(ds.readable)
              xmlString = await response.text()
            } catch {
              // fallback
            }
          }
          if (xmlString) {
            const matches = xmlString.match(tagPattern) || []
            const cleanText = matches.map((m) => m.replace(/<[^>]+>/g, '').trim()).filter(Boolean).join(' ')
            if (cleanText) {
              textParts.push(cleanText)
              if (slideMatch) {
                const slideNum = parseInt(slideMatch[1], 10) || (blocks.length + 1)
                blocks.push({
                  type: 'slide',
                  number: slideNum,
                  title: `Slide ${slideNum}`,
                  text: cleanText
                })
              }
            }
          }
        }
        offset = dataStart + compressedSize
      } else {
        offset += 1
      }
    }

    if (ext === 'docx' && textParts.length > 0) {
      // Split docx text parts into sections
      textParts.forEach((part, idx) => {
        blocks.push({
          type: 'section',
          number: idx + 1,
          title: `Section ${idx + 1}`,
          text: part
        })
      })
    }

    if (textParts.length > 0) {
      return {
        text: boundedText(textParts.join('\n\n')),
        blocks
      }
    }
  }

  const rawString = new TextDecoder('utf-8', { fatal: false }).decode(buffer)
  const cleaned = rawString.replace(/[^\x20-\x7E\s]/g, ' ').replace(/\s+/g, ' ').trim()
  if (cleaned.length > 20) {
    const finalBounded = boundedText(cleaned)
    return {
      text: finalBounded,
      blocks: [{ type: 'section', number: 1, title: file.name, text: finalBounded }]
    }
  }

  throw new Error(`Could not extract readable text from ${file.name}.`)
}

export async function prepareAssistantAttachment(file, onProgress) {
  const validationError = validateAssistantFile(file)
  if (validationError) throw new Error(validationError)
  const kind = attachmentKind(file)
  const common = {
    kind,
    name: file.name.slice(0, 180),
    mimeType: normalizedMimeType(file, kind),
    size: file.size,
  }
  if (kind === 'text') {
    const ext = extensionOf(file.name)
    let text = ''
    let pdf = null
    let blocks = []
    if (ext === 'pdf') {
      pdf = await extractPdfText(file, onProgress)
      text = pdf.text
      blocks = pdf.blocks || []
    } else if (['docx', 'pptx', 'doc', 'ppt'].includes(ext)) {
      onProgress?.(10, `Reading ${file.name}…`)
      const officeRes = await extractOfficeDocumentText(file)
      text = typeof officeRes === 'string' ? officeRes : officeRes.text
      blocks = (officeRes && typeof officeRes === 'object' && officeRes.blocks) ? officeRes.blocks : []
      onProgress?.(100, `Completed ${file.name}`)
    } else {
      text = boundedText(await file.text())
      blocks = [{ type: 'section', number: 1, title: file.name, text }]
    }

    if (!text.trim()) throw new Error(`${file.name} does not contain readable text.`)
    const extractedSize = new TextEncoder().encode(text).byteLength
    return {
      ...common,
      size: extractedSize,
      text,
      blocks,
      ...(pdf?.pageImages?.length ? { pageImages: pdf.pageImages } : {}),
    }
  }
  if (kind === 'image') {
    const prepared = await prepareImageForVision(file, common.mimeType)
    if (prepared) return { ...common, ...prepared }
  }
  return { ...common, dataUrl: await readAsDataUrl(file) }
}

export function validateAttachmentSelection(current, incoming) {
  if (current.length + incoming.length > MAX_ASSISTANT_ATTACHMENTS) {
    return `Attach up to ${MAX_ASSISTANT_ATTACHMENTS} files at a time.`
  }
  const total = [...current, ...incoming].reduce((sum, attachment) => {
    const isUnpreparedText = !attachment.kind && attachmentKind(attachment) === 'text'
    const estimatedSize = isUnpreparedText
      ? Math.min(attachment.size, MAX_TEXT_CHARACTERS * 4)
      : attachment.size
    const pageImageBytes = (attachment.pageImages || []).reduce((pageSum, page) => pageSum + page.size, 0)
    return sum + estimatedSize + pageImageBytes
  }, 0)
  if (total > MAX_TOTAL_ATTACHMENT_BYTES) return 'Attachments must total 25 MB or less.'
  return null
}

export function assistantClipboardFiles(clipboardData) {
  const itemFiles = Array.from(clipboardData?.items || [])
    .filter((item) => item.kind === 'file')
    .map((item) => item.getAsFile?.())
    .filter(Boolean)
  return itemFiles.length ? itemFiles : Array.from(clipboardData?.files || [])
}

export function serializeAssistantAttachment(attachment) {
  if (!attachment || typeof attachment !== 'object') return attachment
  const name = String(attachment.name || 'attachment').slice(0, 180)
  const size = Math.max(1, Number(attachment.size || 1))
  if (attachment.kind === 'image') {
    return {
      kind: 'image',
      name,
      mimeType: String(attachment.mimeType || 'image/png'),
      size,
      dataUrl: String(attachment.dataUrl || ''),
    }
  }
  const text = String(attachment.text || attachment.textContent || attachment.summary || name)
  return {
    kind: 'text',
    name,
    mimeType: String(attachment.mimeType || 'text/plain'),
    size,
    text,
    ...(Array.isArray(attachment.pageImages) && attachment.pageImages.length
      ? { pageImages: attachment.pageImages }
      : {}),
  }
}

export function formatAttachmentSize(bytes) {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}
