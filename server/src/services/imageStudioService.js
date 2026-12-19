import OpenAI, { toFile } from 'openai'
import { getEnv } from '../config/env.js'
import { decodeDataUrl } from './assistantAttachmentService.js'
import { detectImageFormat } from './attachmentStorageService.js'
import { ApiError } from '../utils/apiError.js'

const GEMINI_IMAGE_MODELS = ['gemini-2.5-flash-image', 'gemini-3.1-flash-image-preview', 'gemini-3.1-flash-image']

const styleInstructions = {
  photorealistic: 'Create a polished, photorealistic image with natural lighting and realistic details.',
  cinematic: 'Create a cinematic image with dramatic composition, atmospheric lighting, and rich colour grading.',
  illustration: 'Create a refined editorial illustration with clean shapes, expressive detail, and a cohesive palette.',
  three_d: 'Create a high-end 3D render with tactile materials, studio lighting, and crisp dimensional detail.',
  watercolor: 'Create an elegant watercolor artwork with textured pigment, soft edges, and luminous washes.',
  minimal: 'Create a premium minimal design with generous negative space, restrained colours, and a clear focal point.',
  pixel_art: 'Create detailed pixel art with intentional dithering, readable silhouettes, and a limited palette.',
}

function buildPrompt(prompt, style = 'photorealistic', editing = false) {
  const styleText = styleInstructions[style] || styleInstructions.photorealistic
  const intent = editing
    ? 'Preserve the essential subject and composition unless the user asks to change them.'
    : 'Make the requested result self-contained and visually coherent.'
  return `${styleText} ${intent}\n\nUser request: ${prompt}`
}

function summarizeProviderFailure(label, error) {
  const status = Number(error?.status || 0)
  const msg = String(error?.message || '').toLowerCase()
  if (status === 401 || status === 403) return `${label}: authentication failed (check API key)`
  if (status === 429 && (msg.includes('quota') || msg.includes('credit') || msg.includes('billing') || msg.includes('exceeded'))) {
    return `${label}: billing/quota limit reached (429)`
  }
  if (status === 429) return `${label}: rate limit reached (429)`
  if (error?.name === 'AbortError') return `${label}: timed out`
  return `${label}: ${error?.message || 'unavailable'}`
}

async function generateWithOpenAI({ prompt, style, size, quality, editMode, sourceImage, env, signal }) {
  const model = env.OPENAI_IMAGE_MODEL || 'gpt-image-1'
  const client = new OpenAI({ apiKey: env.OPENAI_API_KEY, timeout: 90_000, maxRetries: 0 })
  const fullPrompt = buildPrompt(prompt, style, editMode)
  const isGptImage = /^gpt-image/i.test(model)
  const request = {
    model,
    prompt: fullPrompt,
    size: size || '1024x1024',
    ...(quality && !isGptImage ? { quality } : {}),
    ...(isGptImage ? {} : { response_format: 'b64_json' }),
  }
  const reqOpts = signal ? { signal } : undefined
  const response = editMode && sourceImage
    ? await client.images.edit(
      { ...request, image: await toFile(decodeDataUrl(sourceImage), sourceImage.name, { type: sourceImage.mimeType }) },
      reqOpts,
    )
    : await client.images.generate(request, reqOpts)

  const image = response?.data?.[0]
  let buffer = null
  if (image?.b64_json) {
    buffer = Buffer.from(image.b64_json, 'base64')
  } else if (image?.url && /^https:\/\//i.test(image.url)) {
    const imgRes = await fetch(image.url, { signal })
    if (imgRes.ok) buffer = Buffer.from(await imgRes.arrayBuffer())
  }
  const detected = detectImageFormat(buffer)
  if (!detected) {
    throw new ApiError(502, 'OpenAI returned an invalid or empty image payload.')
  }
  return {
    buffer,
    mimeType: detected.mimeType,
    ext: detected.ext,
    imageDataUrl: `data:${detected.mimeType};base64,${buffer.toString('base64')}`,
    revisedPrompt: image?.revised_prompt || null,
    provider: 'openai',
    providerLabel: 'OpenAI',
    model,
  }
}

async function generateWithGemini({ prompt, style, editMode, sourceImage, env, signal, modelOverride = null }) {
  const candidateModels = modelOverride && /image/i.test(modelOverride)
    ? [modelOverride, ...GEMINI_IMAGE_MODELS.filter((m) => m !== modelOverride)]
    : GEMINI_IMAGE_MODELS

  const fullPrompt = buildPrompt(prompt, style, editMode)
  const parts = [{ text: fullPrompt }]
  if (editMode && sourceImage?.dataUrl) {
    const rawBuffer = decodeDataUrl(sourceImage)
    parts.push({
      inlineData: {
        mimeType: sourceImage.mimeType || 'image/png',
        data: rawBuffer.toString('base64'),
      },
    })
  }

  let lastError = null
  for (const model of candidateModels) {
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), 35_000)
    const compositeSignal = signal && typeof AbortSignal.any === 'function'
      ? AbortSignal.any([signal, controller.signal])
      : controller.signal
    try {
      const response = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(env.GEMINI_API_KEY)}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            contents: [{ parts }],
            generationConfig: { responseModalities: ['TEXT', 'IMAGE'] },
          }),
          signal: compositeSignal,
        },
      )
      const data = await response.json().catch(() => null)
      if (!response.ok) {
        const err = new Error(data?.error?.message || `Gemini HTTP ${response.status}`)
        err.status = response.status
        lastError = err
        if (response.status === 401 || response.status === 403 || response.status === 429) break
        continue
      }
      const resParts = data?.candidates?.[0]?.content?.parts || []
      const imgPart = resParts.find((part) => part?.inlineData?.data)
      if (!imgPart?.inlineData?.data) {
        lastError = new Error('Gemini did not return an image attachment')
        continue
      }
      const buffer = Buffer.from(imgPart.inlineData.data, 'base64')
      const detected = detectImageFormat(buffer)
      if (!detected) {
        lastError = new Error('Gemini returned invalid image bytes')
        continue
      }
      const textPart = resParts.find((part) => typeof part?.text === 'string' && part.text.trim())
      return {
        buffer,
        mimeType: detected.mimeType,
        ext: detected.ext,
        imageDataUrl: `data:${detected.mimeType};base64,${buffer.toString('base64')}`,
        revisedPrompt: textPart?.text?.trim() || null,
        provider: 'gemini',
        providerLabel: 'Google Gemini',
        model,
      }
    } catch (error) {
      if (error?.name === 'AbortError' && signal?.aborted) throw error
      lastError = error
    } finally {
      clearTimeout(timer)
    }
  }
  throw lastError || new ApiError(502, 'Google Gemini image generation failed.')
}

async function generateWithPollinations({ prompt, style, size, editMode, signal }) {
  if (editMode) throw new ApiError(400, 'Image editing is not supported without OpenAI or Gemini.')
  const fullPrompt = buildPrompt(prompt, style, false)
  const [wStr, hStr] = String(size || '1024x1024').split('x')
  const width = Math.min(1280, Math.max(256, parseInt(wStr, 10) || 1024))
  const height = Math.min(1280, Math.max(256, parseInt(hStr, 10) || 1024))
  const seed = Math.floor(Math.random() * 1_000_000)
  const url = `https://image.pollinations.ai/prompt/${encodeURIComponent(fullPrompt)}?width=${width}&height=${height}&seed=${seed}&model=flux&nologo=true`

  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), 14_000)
  const compositeSignal = signal && typeof AbortSignal.any === 'function'
    ? AbortSignal.any([signal, controller.signal])
    : controller.signal
  try {
    const res = await fetch(url, { signal: compositeSignal })
    if (!res.ok) {
      const err = new Error(`HTTP ${res.status}`)
      err.status = res.status
      throw err
    }
    const contentType = String(res.headers.get('content-type') || '').toLowerCase()
    if (!contentType.startsWith('image/')) {
      throw new ApiError(502, `Pollinations returned non-image response (${contentType || 'unknown'})`)
    }
    const buffer = Buffer.from(await res.arrayBuffer())
    const detected = detectImageFormat(buffer)
    if (!detected) {
      throw new ApiError(502, 'Pollinations returned invalid image bytes.')
    }
    return {
      buffer,
      mimeType: detected.mimeType,
      ext: detected.ext,
      imageDataUrl: `data:${detected.mimeType};base64,${buffer.toString('base64')}`,
      revisedPrompt: null,
      provider: 'pollinations',
      providerLabel: 'Pollinations Flux',
      model: 'flux',
    }
  } finally {
    clearTimeout(timer)
  }
}

export function getImageGenerationCapabilities(env = getEnv()) {
  const providers = []
  if (env.OPENAI_API_KEY) providers.push({ id: 'openai', label: 'OpenAI', model: env.OPENAI_IMAGE_MODEL || 'gpt-image-1' })
  if (env.GEMINI_API_KEY) providers.push({ id: 'gemini', label: 'Google Gemini', model: GEMINI_IMAGE_MODELS[0] })
  return providers
}

export async function createStudioImage({
  prompt,
  mode = 'generate',
  style = 'photorealistic',
  size = '1024x1024',
  quality,
  sourceImage,
  preferredProvider = 'auto',
  preferredModel = null,
  signal = null,
}) {
  const env = getEnv()
  const editMode = mode === 'edit'
  const available = getImageGenerationCapabilities(env)

  const orderedProviders = [...available]
  if (preferredProvider && preferredProvider !== 'auto') {
    orderedProviders.sort((a, b) => (a.id === preferredProvider ? -1 : b.id === preferredProvider ? 1 : 0))
  }

  const failures = []
  for (const entry of orderedProviders) {
    if (signal?.aborted) {
      const abortErr = new Error('Request cancelled')
      abortErr.name = 'AbortError'
      throw abortErr
    }
    try {
      const generated = entry.id === 'openai'
        ? await generateWithOpenAI({ prompt, style, size, quality, editMode, sourceImage, env, signal })
        : await generateWithGemini({
          prompt,
          style,
          editMode,
          sourceImage,
          env,
          signal,
          modelOverride: entry.id === preferredProvider ? preferredModel : null,
        })

      const routingNote = preferredProvider && preferredProvider !== 'auto' && preferredProvider !== generated.provider
        ? `Routed image generation to ${generated.providerLabel} (${generated.model}) because ${preferredProvider} does not support direct image generation.`
        : `Generated with ${generated.providerLabel} (${generated.model}).`

      return {
        ...generated,
        mode,
        style,
        size,
        routingNote,
      }
    } catch (error) {
      if (error?.name === 'AbortError' && signal?.aborted) throw error
      failures.push(summarizeProviderFailure(entry.label, error))
    }
  }

  if (env.NODE_ENV !== 'test' && !editMode) {
    try {
      const fluxResult = await generateWithPollinations({ prompt, style, size, editMode, signal })
      return {
        ...fluxResult,
        mode,
        style,
        size,
        routingNote: failures.length
          ? `Routed to ${fluxResult.providerLabel} after configured provider errors (${failures.join('; ')}).`
          : `Generated with ${fluxResult.providerLabel}.`,
      }
    } catch (error) {
      if (error?.name === 'AbortError' && signal?.aborted) throw error
      failures.push(summarizeProviderFailure('Pollinations Flux', error))
    }
  }

  const detail = failures.length
    ? failures.join(' | ')
    : 'No image-generation provider API key (OPENAI_API_KEY or GEMINI_API_KEY) is configured on the server.'
  throw new ApiError(503, `Image generation failed — ${detail}`)
}
