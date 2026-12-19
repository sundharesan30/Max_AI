export const MAX_TEXT_CHARACTERS = 2_000_000
export const MAX_PDF_OCR_PAGES = 60
export const MAX_PDF_OCR_PAGE_BYTES = 1536 * 1024
export const MAX_PDF_OCR_TOTAL_BYTES = 24 * 1024 * 1024

function readBlobAsDataUrl(blob, fileName) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result))
    reader.onerror = () => reject(new Error(`Could not read ${fileName}`))
    reader.readAsDataURL(blob)
  })
}

/**
 * Determine whether extracted text from a PDF page is sparse enough to require visual OCR rendering.
 */
export function pdfPageNeedsOcr(value) {
  const meaningful = String(value || '')
    .replace(/\b\d+\s*\/\s*\d+\b/g, ' ')
    .replace(/[^\p{L}\p{N}_]+/gu, ' ')
    .trim()
  const words = meaningful.match(/[\p{L}\p{N}_]{2,}/gu) || []
  return meaningful.length < 48 || words.length < 8
}

/**
 * Render an individual PDF page to a bounded JPEG data URL for server-side visual extraction.
 */
export async function renderPdfPageForOcr(page, pageNumber, fileName) {
  const baseViewport = page.getViewport({ scale: 1 })
  const scale = Math.min(2, 1500 / Math.max(baseViewport.width, baseViewport.height))
  const viewport = page.getViewport({ scale })
  const canvas = document.createElement('canvas')
  canvas.width = Math.max(1, Math.round(viewport.width))
  canvas.height = Math.max(1, Math.round(viewport.height))
  const context = canvas.getContext('2d', { alpha: false })
  if (!context) throw new Error(`Could not prepare page ${pageNumber} of ${fileName} for reading.`)
  context.fillStyle = '#ffffff'
  context.fillRect(0, 0, canvas.width, canvas.height)
  await page.render({ canvasContext: context, viewport }).promise
  let blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.84))
  if (blob?.size > MAX_PDF_OCR_PAGE_BYTES) {
    blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.68))
  }
  if (!blob || blob.size > MAX_PDF_OCR_PAGE_BYTES) {
    throw new Error(`Page ${pageNumber} of ${fileName} is too detailed to prepare safely. Try a smaller PDF.`)
  }
  return {
    pageNumber,
    name: `${fileName} - page ${pageNumber}.jpg`.slice(0, 180),
    mimeType: 'image/jpeg',
    size: blob.size,
    dataUrl: await readBlobAsDataUrl(blob, fileName),
  }
}

/**
 * Extract structured text pages and fallback OCR page renders from a PDF file using pdfjs-dist.
 */
export async function extractPdfDocument(file, onProgress) {
  const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs')
  pdfjs.GlobalWorkerOptions.workerSrc = new URL('pdfjs-dist/legacy/build/pdf.worker.mjs', import.meta.url).toString()
  onProgress?.(5, `Loading ${file.name}…`)
  const pdf = await pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()) }).promise
  const pages = []
  const blocks = []
  let characterCount = 0
  let wasTruncated = false
  let ocrBytes = 0
  const pageImages = []
  const truncationNotice = '\n\n[The PDF is longer than the document-library reading limit and was safely truncated.]'
  const contentLimit = MAX_TEXT_CHARACTERS - truncationNotice.length

  for (let pageNumber = 1; pageNumber <= pdf.numPages; pageNumber += 1) {
    const pagePercent = Math.min(95, Math.round((pageNumber / pdf.numPages) * 90) + 5)
    onProgress?.(pagePercent, `Reading page ${pageNumber} of ${pdf.numPages}…`)
    const page = await pdf.getPage(pageNumber)
    const content = await page.getTextContent()
    const pageText = content.items.map((item) => ('str' in item ? item.str : '')).join(' ').trim()
    const isScanned = pdfPageNeedsOcr(pageText)
    if (isScanned) {
      if (pageImages.length >= MAX_PDF_OCR_PAGES) {
        throw new Error(`${file.name} has more than ${MAX_PDF_OCR_PAGES} scanned pages. Split it into smaller PDFs and upload them separately.`)
      }
      const pageImage = await renderPdfPageForOcr(page, pageNumber, file.name)
      ocrBytes += pageImage.size
      if (ocrBytes > MAX_PDF_OCR_TOTAL_BYTES) {
        throw new Error(`${file.name} needs more than 24 MB of page images for reading. Split it into smaller PDFs and try again.`)
      }
      pageImages.push(pageImage)
    }
    const cleanText = isScanned ? '' : pageText
    const labelledPage = `Page ${pageNumber}\n${cleanText || '[Scanned page awaiting visual text extraction]'}`
    const separatorLength = pages.length ? 2 : 0
    const remaining = contentLimit - characterCount - separatorLength
    if (remaining <= 0) {
      wasTruncated = true
      break
    }
    pages.push(labelledPage.slice(0, remaining))
    blocks.push({
      type: 'page',
      number: pageNumber,
      title: `Page ${pageNumber}`,
      text: cleanText || '[Scanned page awaiting visual text extraction]',
    })
    characterCount += Math.min(labelledPage.length, remaining) + separatorLength
    if (labelledPage.length > remaining || (pageNumber < pdf.numPages && characterCount >= contentLimit)) {
      wasTruncated = true
      break
    }
  }

  onProgress?.(100, `Completed ${file.name}`)
  const text = `${pages.join('\n\n').trim()}${wasTruncated ? truncationNotice : ''}`.trim()
  if (!text) throw new Error(`${file.name} does not contain readable pages.`)
  return { text, pageImages, blocks }
}
