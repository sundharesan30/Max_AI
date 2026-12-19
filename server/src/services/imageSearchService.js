import { buildSignedImageProxyUrl, fetchVerifiedRemoteImage } from './attachmentStorageService.js'

const IMAGE_GENERATION_VERB_RE = /\b(?:generate|create|draw|paint|sketch|render|make|design)\b/i
const IMAGE_NOUN_RE = /\b(?:image|images|photo|photos|photograph|photographs|picture|pictures|pic|pics|wallpaper|wallpapers|portrait|portraits|poster|logo|artwork|illustration|avatar)\b/i
const VISUAL_SHOWCASE_RE = /\b(?:show|send|find|get|give|display|fetch|pull up)\b.*\b(?:images?|photos?|photographs?|pictures?|pics?|wallpapers?|portraits?|designs?|looks?|styles?|fashion\s+models?|outfits?|interiors?|exteriors?|bikes?|cars?)\b|\b(?:images?|photos?|pictures?|pics?)\s+(?:of|for|about|kaattu|anuppu|send|kudu)\b/i
const NON_IMAGE_SHOW_RE = /\b(?:tasks?|reminders?|calendar|events?|emails?|inbox|mails?|notes?|habits?|projects?|files?|documents?|folders?|schedule|weather|forecast|scores?|standings|news|code|example|steps?|tutorial|explain|how\s+to|why|what\s+is)\b/i
const WATERMARKED_STOCK_HOSTS_RE = /(?:^|\.)(?:gettyimages|shutterstock|alamy|istockphoto|dreamstime|123rf|depositphotos|vecteezy|watermark)\./i

export function detectImageGenerationIntent(message) {
  const text = String(message || '').trim()
  if (!text) return null

  const blockMatch = text.match(/--- PROMPT START ---\s*([\s\S]*?)\s*--- PROMPT END ---/i)
  if (blockMatch?.[1]) {
    return { prompt: blockMatch[1].trim(), isExplicit: true }
  }

  // e.g. "Design a logo for my brand", "Create a cinematic wallpaper", "Generate an image of a futuristic bike"
  const explicitGen =
    /\b(?:generate|create|draw|paint|sketch|render|make)\s+(?:an?\s+|some\s+|me\s+(?:an?\s+)?)?(?:[a-z0-9-]+\s+){0,3}(?:image|photo|picture|pic|portrait|wallpaper|logo|illustration|artwork|painting|drawing|poster|diagram)\b/i.test(text)
    || /\bdesign\s+(?:an?\s+|me\s+(?:an?\s+)?)?(?:[a-z0-9-]+\s+){0,2}(?:logo|emblem|icon|poster|wallpaper|banner|illustration|mascot|cover|thumbnail)\b/i.test(text)
    || /\b(?:image|photo|picture|logo|wallpaper|portrait)\s+(?:generate|create|draw|make)\s+(?:pannu|panni\s+kudu|seiyyi)\b/i.test(text)

  if (!explicitGen) return null

  const cleanedPrompt = text
    .replace(/^(?:hey\s+max[,!]?\s*|max[,!]?\s*)?(?:please\s+)?(?:can|could|would)\s+you\s+/i, '')
    .replace(/^(?:generate|create|draw|make|paint|sketch|render|design)\s+(?:me\s+)?(?:an?\s+)?(?:image|picture|photo|artwork|illustration)\s+(?:of|showing|depicting)?\s*/i, '')
    .trim()

  return {
    prompt: (cleanedPrompt.length >= 4 ? cleanedPrompt : text).slice(0, 900),
    isExplicit: true,
  }
}

export function detectImageSearchIntent(message, { hasImageAttachments = false } = {}) {
  const text = String(message || '').trim()
  if (!text || hasImageAttachments) return null
  if (detectImageGenerationIntent(text)) return null
  if (NON_IMAGE_SHOW_RE.test(text) && !IMAGE_NOUN_RE.test(text)) return null

  const hasVisualVerb = VISUAL_SHOWCASE_RE.test(text)
  const hasExplicitNoun = IMAGE_NOUN_RE.test(text)
  const startsVisualLookup = /^(?:show|send|find|get|give|display)\s+(?:me\s+)?(?:some\s+|few\s+|different\s+)?(.+)$/i.test(text)

  if (!hasVisualVerb && !(hasExplicitNoun && !IMAGE_GENERATION_VERB_RE.test(text))) {
    return null
  }
  if (!hasExplicitNoun && !startsVisualLookup) return null

  let query = text
    .replace(/^(?:hey\s+max[,!]?\s*|max[,!]?\s*)?(?:please\s+)?(?:can|could|would)\s+you\s+/i, '')
    .replace(/^(?:show|send|find|get|give|display|fetch|pull\s+up)\s+(?:me\s+)?(?:some\s+|a\s+few\s+|different\s+)?/i, '')
    .replace(/\b(?:please|kindly|for\s+me|right\s+now|anuppu|kaattu|send\s+pannu|kudu)\b/gi, ' ')
    .replace(/[?.!,]+$/g, '')
    .replace(/\s+/g, ' ')
    .trim()

  // Preserve helpful visual keyword ifstripped (e.g. "Dhoni photos" -> "Dhoni photo" or keep clean subject)
  if (!query || query.length < 2) return null
  return {
    query: query.slice(0, 120),
    subject: query.replace(/\b(?:image|images|photo|photos|photograph|photographs|picture|pictures|pic|pics|wallpaper|wallpapers)\b/gi, ' ').replace(/\s+/g, ' ').trim() || query,
  }
}

async function searchDuckDuckGoImages(query, { signal, fetchImpl = fetch } = {}) {
  try {
    const landing = await fetchImpl(
      `https://duckduckgo.com/?${new URLSearchParams({ q: query, iax: 'images', ia: 'images' }).toString()}`,
      {
        headers: {
          'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
          'Accept-Language': 'en-US,en;q=0.9',
        },
        signal,
      },
    )
    if (!landing.ok) return []
    const html = await landing.text()
    const vqdMatch = html.match(/vqd=(["']?)([^"'&\s]+)\1/i)
    if (!vqdMatch?.[2]) return []

    const apiUrl = `https://duckduckgo.com/i.js?${new URLSearchParams({
      l: 'us-en',
      o: 'json',
      q: query,
      vqd: vqdMatch[2],
      f: ',,,',
      p: '1',
    }).toString()}`
    const res = await fetchImpl(apiUrl, {
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
        Referer: 'https://duckduckgo.com/',
      },
      signal,
    })
    if (!res.ok) return []
    const payload = await res.json().catch(() => null)
    const items = Array.isArray(payload?.results) ? payload.results : []
    return items
      .filter((item) => {
        if (!/^https:\/\//i.test(String(item?.image || ''))) return false
        if (Number(item?.width || 400) < 180 || Number(item?.height || 400) < 180) return false
        try {
          const imgHost = new URL(item.image).hostname
          const srcHost = item.url ? new URL(item.url).hostname : ''
          if (WATERMARKED_STOCK_HOSTS_RE.test(imgHost) || WATERMARKED_STOCK_HOSTS_RE.test(srcHost)) return false
        } catch {
          return false
        }
        return true
      })
      .slice(0, 12)
      .map((item) => {
        let sourceDomain = ''
        try {
          sourceDomain = new URL(item.url || item.image).hostname.replace(/^www\./, '')
        } catch {
          sourceDomain = 'web'
        }
        return {
          title: String(item.title || query).trim().slice(0, 140),
          imageUrl: String(item.image).trim(),
          sourceUrl: /^https?:\/\//i.test(String(item.url || '')) ? String(item.url).trim() : String(item.image).trim(),
          sourceName: sourceDomain,
          width: Number(item.width) || null,
          height: Number(item.height) || null,
          provider: 'duckduckgo',
        }
      })
  } catch {
    return []
  }
}

async function searchWikimediaCommonsImages(query, { signal, fetchImpl = fetch } = {}) {
  try {
    const endpoint = `https://commons.wikimedia.org/w/api.php?${new URLSearchParams({
      action: 'query',
      generator: 'search',
      gsrsearch: query,
      gsrnamespace: '6',
      gsrlimit: '8',
      prop: 'imageinfo',
      iiprop: 'url|mime|size',
      iiurlwidth: '960',
      format: 'json',
      formatversion: '2',
    }).toString()}`
    const res = await fetchImpl(endpoint, {
      headers: { 'User-Agent': 'MAX/2.0 (image-search)' },
      signal,
    })
    if (!res.ok) return []
    const data = await res.json().catch(() => null)
    const pages = Array.isArray(data?.query?.pages) ? data.query.pages : []
    return pages
      .map((page) => {
        const info = page?.imageinfo?.[0]
        const imageUrl = info?.thumburl || info?.url || ''
        if (!/^https:\/\//i.test(imageUrl)) return null
        if (!/^image\/(?:jpeg|png|webp|gif)$/i.test(String(info?.mime || ''))) return null
        const title = String(page?.title || '').replace(/^File:/i, '').replace(/\.[^.]+$/, '').replace(/_/g, ' ').trim()
        return {
          title: title || query,
          imageUrl,
          sourceUrl: info?.descriptionurl || `https://commons.wikimedia.org/wiki/${encodeURIComponent(page.title || '')}`,
          sourceName: 'commons.wikimedia.org',
          width: Number(info?.thumbwidth || info?.width) || null,
          height: Number(info?.thumbheight || info?.height) || null,
          provider: 'wikimedia',
        }
      })
      .filter(Boolean)
  } catch {
    return []
  }
}

async function searchOpenverseImages(query, { signal, fetchImpl = fetch } = {}) {
  try {
    const endpoint = `https://api.openverse.org/v1/images/?${new URLSearchParams({
      q: query,
      page_size: '8',
    }).toString()}`
    const res = await fetchImpl(endpoint, {
      headers: { 'User-Agent': 'MAX/2.0 (image-search)' },
      signal,
    })
    if (!res.ok) return []
    const data = await res.json().catch(() => null)
    const results = Array.isArray(data?.results) ? data.results : []
    return results
      .filter((item) => /^https:\/\//i.test(String(item?.url || '')))
      .map((item) => ({
        title: String(item.title || query).trim().slice(0, 140),
        imageUrl: String(item.url).trim(),
        sourceUrl: /^https?:\/\//i.test(String(item.foreign_landing_url || '')) ? String(item.foreign_landing_url).trim() : String(item.url).trim(),
        sourceName: String(item.source || 'openverse.org'),
        width: Number(item.width) || null,
        height: Number(item.height) || null,
        provider: 'openverse',
      }))
  } catch {
    return []
  }
}

function dedupeImageCandidates(candidates) {
  const seen = new Set()
  const unique = []
  for (const item of candidates) {
    if (!item?.imageUrl) continue
    const key = item.imageUrl.split('#')[0].toLowerCase()
    if (seen.has(key)) continue
    seen.add(key)
    unique.push(item)
  }
  return unique
}

export async function searchWebImages(query, { limit = 4, signal, fetchImpl = fetch } = {}) {
  const trimmed = String(query || '').trim()
  if (!trimmed) return []

  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), 14_000)
  const compositeSignal = signal && typeof AbortSignal.any === 'function'
    ? AbortSignal.any([signal, controller.signal])
    : controller.signal

  try {
    // Query sources concurrently for speed and resilience
    const [ddgResults, commonsResults, openverseResults] = await Promise.all([
      searchDuckDuckGoImages(trimmed, { signal: compositeSignal, fetchImpl }),
      searchWikimediaCommonsImages(trimmed, { signal: compositeSignal, fetchImpl }),
      searchOpenverseImages(trimmed, { signal: compositeSignal, fetchImpl }),
    ])

    const candidates = dedupeImageCandidates([
      ...ddgResults,
      ...commonsResults,
      ...openverseResults,
    ]).slice(0, 14)

    if (!candidates.length) return []

    // Pre-verify candidate image URLs in parallel so we only return genuine, loadable raster images
    const verified = []
    const checks = candidates.map(async (candidate) => {
      try {
        const fetched = await fetchVerifiedRemoteImage(candidate.imageUrl, {
          signal: compositeSignal,
          timeoutMs: 4_000,
          fetchImpl,
        })
        if (fetched?.buffer?.byteLength) {
          verified.push({
            id: `webimg-${verified.length + 1}`,
            kind: 'web_image',
            name: candidate.title || trimmed,
            title: candidate.title || trimmed,
            mimeType: fetched.mimeType,
            size: fetched.buffer.byteLength,
            imageUrl: candidate.imageUrl,
            proxyUrl: buildSignedImageProxyUrl(candidate.imageUrl),
            sourceUrl: candidate.sourceUrl,
            sourceName: candidate.sourceName,
            width: candidate.width,
            height: candidate.height,
            provider: candidate.provider,
          })
        }
      } catch {
        // Drop broken, hotlink-blocked, non-image, or timeout URLs cleanly
      }
    })
    await Promise.allSettled(checks)

    // Prioritize DuckDuckGo / Wikimedia diversity while respecting requested limit
    const providerOrder = { duckduckgo: 0, wikimedia: 1, openverse: 2 }
    verified.sort((a, b) => (providerOrder[a.provider] ?? 9) - (providerOrder[b.provider] ?? 9))
    return verified.slice(0, limit)
  } finally {
    clearTimeout(timer)
  }
}
