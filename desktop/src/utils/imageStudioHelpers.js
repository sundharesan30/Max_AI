export const IMAGE_STUDIO_STYLES = Object.freeze([
  ['photorealistic', 'Photo'],
  ['cinematic', 'Cinema'],
  ['illustration', 'Illustration'],
  ['three_d', '3D'],
  ['watercolor', 'Watercolor'],
  ['minimal', 'Minimal'],
  ['pixel_art', 'Pixel art'],
])

export const IMAGE_SIZE_OPTIONS = Object.freeze([
  ['1024x1024', 'Square'],
  ['1536x1024', 'Landscape'],
  ['1024x1536', 'Portrait'],
])

export const IMAGE_QUALITY_OPTIONS = Object.freeze([
  ['low', 'Fast'],
  ['medium', 'Detailed'],
])

export const ACCEPTED_IMAGE_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp'])
export const MAX_IMAGE_STUDIO_BYTES = 8 * 1024 * 1024

export function validateImageStudioFile(file) {
  if (!file) return 'Choose an image file.'
  if (!ACCEPTED_IMAGE_TYPES.has(file.type)) {
    return 'Use a PNG, JPG, or WebP image for editing.'
  }
  if (file.size > MAX_IMAGE_STUDIO_BYTES) {
    return 'Choose an image smaller than 8 MB.'
  }
  return ''
}

export function readImageDataUrl(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve({
      name: file.name,
      mimeType: file.type,
      size: file.size,
      dataUrl: String(reader.result),
    })
    reader.onerror = () => reject(new Error('MAX could not read that image.'))
    reader.readAsDataURL(file)
  })
}

export function estimateBase64DataUrlBytes(dataUrl) {
  const value = String(dataUrl || '')
  const commaIdx = value.indexOf(',')
  if (commaIdx === -1) return 0
  return Math.max(0, Math.floor((value.length - commaIdx - 1) * 0.75))
}
