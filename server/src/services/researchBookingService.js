import { dateKeyInZone } from '../utils/timeZone.js'

const FLIGHT_REGEX = /\b(flights?|airfare|airlines?|fly(?:ing)?\s+(?:from|to))\b/i
const TRAIN_REGEX = /\b(trains?|irctc|railway|rail\s*tickets?)\b/i
const HOTEL_REGEX = /\b(hotels?|stays?|hostels?|resorts?|rooms?\s+(?:near|in))\b/i
const BUS_REGEX = /\b(bus(?:es|\s+services?)?|redbus)\b/i
const MOVIE_REGEX = /\b(movie\s+tickets?|cinema|showtimes?|theatre|theater|bookmyshow)\b/i
const SHOPPING_REGEX = /\b(cheapest\s+(?:available\s+)?(?:laptop|phone|tablet|monitor|headphones?|tv|product|pc)|buy\s+.+?\s+online|compare\s+prices?\s+(?:of|for))\b/i
const NEAR_ME_REGEX = /\b(near\s+(?:me|this\s+location|here)|around\s+(?:me|here))\b/i

function cleanPlace(value) {
  return String(value || '')
    .replace(/\b(?:today|tomorrow|tonight|this\s+\w+|next\s+\w+|on\s+\d{4}-\d{2}-\d{2})\b/gi, '')
    .replace(/[?.!,]+$/, '')
    .replace(/\s+/g, ' ')
    .trim()
}

export function resolveRelativeBookingDate(message, timeZone = 'UTC', now = new Date()) {
  const text = String(message || '')
  const todayKey = dateKeyInZone(now, timeZone)
  const addDays = (baseKey, days) => {
    const dt = new Date(`${baseKey}T12:00:00Z`)
    dt.setUTCDate(dt.getUTCDate() + days)
    return dt.toISOString().slice(0, 10)
  }

  const isoMatch = text.match(/\b(\d{4}-\d{2}-\d{2})\b/)
  if (isoMatch) return isoMatch[1]
  if (/\btomorrow\b/i.test(text)) return addDays(todayKey, 1)
  if (/\b(?:day\s+after\s+tomorrow)\b/i.test(text)) return addDays(todayKey, 2)
  if (/\b(?:today|tonight)\b/i.test(text)) return todayKey

  const weekdays = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday']
  const dayMatch = text.match(/\b(?:next\s+|this\s+|on\s+)?(sunday|monday|tuesday|wednesday|thursday|friday|saturday)\b/i)
  if (dayMatch) {
    const targetIdx = weekdays.indexOf(dayMatch[1].toLowerCase())
    const todayDate = new Date(`${todayKey}T12:00:00Z`)
    const todayIdx = todayDate.getUTCDay()
    let diff = (targetIdx - todayIdx + 7) % 7
    if (diff === 0 || /\bnext\b/i.test(dayMatch[0])) diff += 7
    return addDays(todayKey, diff)
  }

  return addDays(todayKey, 1)
}

export function parseBookingIntent(message, timeZone = 'UTC', userLocation = null, now = new Date()) {
  const text = String(message || '').trim()
  if (!text) return null

  let category = null
  if (FLIGHT_REGEX.test(text)) category = 'flights'
  else if (TRAIN_REGEX.test(text)) category = 'trains'
  else if (BUS_REGEX.test(text)) category = 'buses'
  else if (HOTEL_REGEX.test(text)) category = 'hotels'
  else if (MOVIE_REGEX.test(text)) category = 'movies'
  else if (SHOPPING_REGEX.test(text)) category = 'shopping'

  if (!category) return null

  const dateKey = resolveRelativeBookingDate(text, timeZone, now)
  const nearMe = NEAR_ME_REGEX.test(text)
  const permittedCity = String(userLocation?.city || '').trim()

  const fromTo = text.match(/\bfrom\s+([a-z][a-z\s.-]{1,40}?)\s+to\s+([a-z][a-z\s.-]{1,40}?)(?=\s+(?:today|tomorrow|tonight|next|this|on\b)|[?.!,]|$)/i)
  const toOnly = !fromTo ? text.match(/\bto\s+([a-z][a-z\s.-]{1,40}?)(?=\s+(?:today|tomorrow|tonight|next|this|on\b)|[?.!,]|$)/i) : null
  const inPlace = text.match(/\b(?:in|at|near)\s+(?!me\b|here\b|this\s+location\b)([a-z][a-z\s.-]{1,40}?)(?=\s+(?:today|tomorrow|tonight|next|this|on\b)|[?.!,]|$)/i)

  const origin = cleanPlace(fromTo?.[1] || '') || (['flights', 'trains', 'buses'].includes(category) ? permittedCity : '')
  const destination = cleanPlace(fromTo?.[2] || toOnly?.[1] || inPlace?.[1] || '')
  const city = cleanPlace(inPlace?.[1] || '') || (nearMe ? permittedCity : '') || destination

  const missingDetails = []
  if (['flights', 'trains', 'buses'].includes(category)) {
    if (!destination) missingDetails.push('destination city')
    if (!origin) missingDetails.push('departure city')
  }
  if ((category === 'hotels' || category === 'movies') && !city) {
    missingDetails.push('city or area (share your city or configure location in Connected apps)')
  }

  return {
    category,
    rawQuery: text,
    origin,
    destination,
    city,
    nearMe,
    dateKey,
    missingDetails,
    usedSavedCity: Boolean(!fromTo?.[1] && permittedCity && (origin === permittedCity || (nearMe && city === permittedCity))),
  }
}

export function buildBookingOptions(parsed) {
  const { category, origin, destination, city, dateKey, rawQuery } = parsed
  const enc = encodeURIComponent

  if (category === 'flights') {
    const q = `Flights from ${origin} to ${destination} on ${dateKey}`
    return [
      {
        provider: 'Google Flights',
        url: `https://www.google.com/travel/flights?q=${enc(q)}`,
        focus: `${origin} -> ${destination} (${dateKey})`,
        note: 'Aggregated airline fares & timings',
      },
      {
        provider: 'Skyscanner',
        url: `https://www.skyscanner.co.in/transport/flights/?adultsv2=1&q=${enc(`${origin} to ${destination} ${dateKey}`)}`,
        focus: `${origin} -> ${destination}`,
        note: 'Multi-carrier price comparison',
      },
      {
        provider: 'MakeMyTrip',
        url: `https://www.makemytrip.com/flights/?q=${enc(q)}`,
        focus: `Domestic & international carriers`,
        note: 'Check baggage rules on carrier site',
      },
    ]
  }

  if (category === 'trains') {
    const q = `${origin} to ${destination} trains on ${dateKey}`
    return [
      {
        provider: 'IRCTC Next Generation eTicketing',
        url: 'https://www.irctc.co.in/nget/train-search',
        focus: `${origin} -> ${destination} (${dateKey})`,
        note: 'Official Indian Railways booking portal',
      },
      {
        provider: 'ConfirmTkt',
        url: `https://www.confirmtkt.com/rbooking-d/trains-between-stations?q=${enc(q)}`,
        focus: `Seat availability & waitlist trends`,
        note: 'Confirm real-time seat quota on IRCTC before paying',
      },
    ]
  }

  if (category === 'buses') {
    const label = origin && destination ? `${origin} to ${destination}` : (destination || rawQuery)
    return [
      {
        provider: 'redBus',
        url: `https://www.redbus.in/search?q=${enc(`${label} ${dateKey}`)}`,
        focus: `${label} (${dateKey})`,
        note: 'Compare AC/sleeper operators & boarding points',
      },
      {
        provider: 'AbhiBus',
        url: `https://www.abhibus.com/search?q=${enc(`${label} ${dateKey}`)}`,
        focus: `${label} (${dateKey})`,
        note: 'Compare seat layouts & cancellation terms',
      },
    ]
  }

  if (category === 'hotels') {
    const loc = city || destination || 'city'
    return [
      {
        provider: 'Booking.com',
        url: `https://www.booking.com/searchresults.html?ss=${enc(loc)}`,
        focus: `Hotels in ${loc}`,
        note: 'Filter by guest rating, cancellation, & price',
      },
      {
        provider: 'Google Travel Hotels',
        url: `https://www.google.com/travel/hotels?q=${enc(`hotels in ${loc} ${dateKey}`)}`,
        focus: `Map view & rate comparison in ${loc}`,
        note: 'Shows taxes/total before partner checkout',
      },
    ]
  }

  if (category === 'movies') {
    const loc = city || 'your city'
    return [
      {
        provider: 'BookMyShow',
        url: `https://in.bookmyshow.com/explore/movies?q=${enc(loc)}`,
        focus: `Movies & cinemas in ${loc}`,
        note: 'Live showtimes & theatre seat layouts',
      },
      {
        provider: 'District by Zomato',
        url: `https://www.district.in/movies?q=${enc(loc)}`,
        focus: `Showtimes near ${loc}`,
        note: 'Check screen format & convenience fees before payment',
      },
    ]
  }

  // shopping (e.g. cheapest available laptop)
  const productQuery = cleanPlace(
    rawQuery.replace(/^(?:find|search|compare|look\s+up|get)\s+(?:me\s+)?(?:the\s+)?/i, ''),
  ) || rawQuery
  return [
    {
      provider: 'Amazon India',
      url: `https://www.amazon.in/s?k=${enc(productQuery)}&s=price-asc-rank`,
      focus: productQuery,
      note: 'Sorted low-to-high price (verify specs & seller)',
    },
    {
      provider: 'Flipkart',
      url: `https://www.flipkart.com/search?q=${enc(productQuery)}&sort=price_asc`,
      focus: productQuery,
      note: 'Compare RAM, SSD, warranty, and bank offers',
    },
    {
      provider: 'Google Shopping',
      url: `https://www.google.com/search?tbm=shop&q=${enc(productQuery)}`,
      focus: productQuery,
      note: 'Cross-retailer listing lookup',
    },
  ]
}

function isSafeHttpsUrl(value) {
  try {
    const parsed = new URL(String(value || '').trim())
    if (parsed.protocol !== 'https:') return false
    const host = parsed.hostname.toLowerCase()
    if (!host || host === 'localhost' || host.endsWith('.local') || /^\d+\.\d+\.\d+\.\d+$/.test(host)) {
      return false
    }
    return true
  } catch {
    return false
  }
}

function decodeXmlOrHtml(value) {
  return String(value || '')
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&nbsp;/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

function isAbortLike(error, signal) {
  return Boolean(
    signal?.aborted
    || error?.name === 'AbortError'
    || error?.name === 'TimeoutError' && signal?.aborted
    || /request cancelled/i.test(String(error?.message || '')),
  )
}

function combineSignals(parentSignal, timeoutMs = 4000) {
  const timeoutSignal = AbortSignal.timeout(timeoutMs)
  if (!parentSignal) return timeoutSignal
  if (typeof AbortSignal.any === 'function') {
    return AbortSignal.any([parentSignal, timeoutSignal])
  }
  return parentSignal
}

function hostDomainLabel(url) {
  try {
    return new URL(url).hostname.replace(/^www\./, '')
  } catch {
    return ''
  }
}

export function parseGoogleNewsRss(xmlText, limit = 4) {
  const text = String(xmlText || '')
  if (!text.includes('<item')) return []
  const items = []
  const itemMatches = text.matchAll(/<item\b[^>]*>([\s\S]*?)<\/item>/gi)
  for (const match of itemMatches) {
    if (items.length >= limit) break
    const block = match[1] || ''
    const rawTitle = block.match(/<title\b[^>]*>([\s\S]*?)<\/title>/i)?.[1] || ''
    const rawLink = block.match(/<link\b[^>]*>([\s\S]*?)<\/link>/i)?.[1] || ''
    const rawDate = block.match(/<pubDate\b[^>]*>([\s\S]*?)<\/pubDate>/i)?.[1] || ''
    const sourceMatch = block.match(/<source\b([^>]*)>([\s\S]*?)<\/source>/i)
    const rawDesc = block.match(/<description\b[^>]*>([\s\S]*?)<\/description>/i)?.[1] || ''

    const url = decodeXmlOrHtml(rawLink)
    if (!isSafeHttpsUrl(url)) continue
    const title = decodeXmlOrHtml(rawTitle)
    if (!title) continue
    const sourceName = decodeXmlOrHtml(sourceMatch?.[2] || '') || hostDomainLabel(url)
    const publishedAt = decodeXmlOrHtml(rawDate)
    const snippet = decodeXmlOrHtml(rawDesc).slice(0, 240)
    items.push({
      title,
      url,
      snippet: snippet || (sourceName ? `Reported by ${sourceName}${publishedAt ? ` on ${publishedAt}` : ''}.` : ''),
      sourceName,
      publishedAt,
      provider: 'google_news',
    })
  }
  return items
}

function normalizeResearchResults(items = [], maxResults = 6) {
  const seen = new Set()
  const out = []
  for (const item of items) {
    if (!item || !isSafeHttpsUrl(item.url)) continue
    const dedupeKey = String(item.url).split('#')[0].replace(/\/$/, '').toLowerCase()
    if (seen.has(dedupeKey)) continue
    seen.add(dedupeKey)
    out.push({
      title: String(item.title || hostDomainLabel(item.url) || 'Web source').slice(0, 180),
      url: String(item.url).trim(),
      snippet: String(item.snippet || '').slice(0, 320),
      sourceName: String(item.sourceName || hostDomainLabel(item.url) || item.provider || 'web').slice(0, 80),
      publishedAt: item.publishedAt ? String(item.publishedAt).slice(0, 60) : '',
      provider: String(item.provider || 'web'),
    })
    if (out.length >= maxResults) break
  }
  return out
}

export async function performWebResearch(query, { env = {}, fetchImpl = globalThis.fetch, signal, maxResults = 6 } = {}) {
  if (signal?.aborted) {
    throw Object.assign(new Error('Request cancelled'), { name: 'AbortError' })
  }
  if (typeof fetchImpl !== 'function') {
    return {
      provider: 'none',
      providersUsed: [],
      attemptedProviders: [],
      failedProviders: [],
      results: [],
      liveDataAvailable: false,
      fetchedAt: new Date().toISOString(),
      note: 'HTTP client unavailable.',
    }
  }

  const trimmed = String(query || '').trim().slice(0, 300)
  if (!trimmed) {
    return {
      provider: 'none',
      providersUsed: [],
      attemptedProviders: [],
      failedProviders: [],
      results: [],
      liveDataAvailable: false,
      fetchedAt: new Date().toISOString(),
      note: 'Empty search query.',
    }
  }

  const attemptedProviders = []
  const failedProviders = []

  // 1. Optional Brave Search API
  if (env.BRAVE_SEARCH_API_KEY) {
    attemptedProviders.push('brave')
    try {
      const res = await fetchImpl(
        `https://api.search.brave.com/res/v1/web/search?q=${encodeURIComponent(trimmed)}&count=5`,
        {
          headers: { Accept: 'application/json', 'X-Subscription-Token': env.BRAVE_SEARCH_API_KEY },
          signal: combineSignals(signal, 4500),
        },
      )
      if (res?.ok && typeof res.json === 'function') {
        const json = await res.json().catch(() => ({}))
        const results = normalizeResearchResults((json?.web?.results || []).slice(0, 5).map((r) => ({
          title: r.title,
          url: r.url,
          snippet: decodeXmlOrHtml(r.description || ''),
          sourceName: hostDomainLabel(r.url),
          publishedAt: r.age || '',
          provider: 'brave',
        })), maxResults)
        if (results.length > 0) {
          return {
            provider: 'brave',
            providersUsed: ['brave'],
            attemptedProviders,
            failedProviders,
            results,
            liveDataAvailable: true,
            fetchedAt: new Date().toISOString(),
            note: '',
          }
        }
      } else {
        failedProviders.push({ provider: 'brave', reason: `HTTP ${res?.status || 'error'}` })
      }
    } catch (err) {
      if (isAbortLike(err, signal)) throw Object.assign(new Error('Request cancelled'), { name: 'AbortError' })
      failedProviders.push({ provider: 'brave', reason: err?.message || 'Request failed' })
    }
  }

  // 2. Optional Tavily Search API
  if (env.TAVILY_API_KEY) {
    attemptedProviders.push('tavily')
    try {
      const res = await fetchImpl('https://api.tavily.com/search', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ api_key: env.TAVILY_API_KEY, query: trimmed, max_results: 5 }),
        signal: combineSignals(signal, 4500),
      })
      if (res?.ok && typeof res.json === 'function') {
        const json = await res.json().catch(() => ({}))
        const results = normalizeResearchResults((json?.results || []).slice(0, 5).map((r) => ({
          title: r.title,
          url: r.url,
          snippet: decodeXmlOrHtml(r.content || ''),
          sourceName: hostDomainLabel(r.url),
          publishedAt: r.published_date || '',
          provider: 'tavily',
        })), maxResults)
        if (results.length > 0) {
          return {
            provider: 'tavily',
            providersUsed: ['tavily'],
            attemptedProviders,
            failedProviders,
            results,
            liveDataAvailable: true,
            fetchedAt: new Date().toISOString(),
            note: '',
          }
        }
      } else {
        failedProviders.push({ provider: 'tavily', reason: `HTTP ${res?.status || 'error'}` })
      }
    } catch (err) {
      if (isAbortLike(err, signal)) throw Object.assign(new Error('Request cancelled'), { name: 'AbortError' })
      failedProviders.push({ provider: 'tavily', reason: err?.message || 'Request failed' })
    }
  }

  // 3. Optional SerpAPI
  if (env.SERPAPI_API_KEY) {
    attemptedProviders.push('serpapi')
    try {
      const res = await fetchImpl(
        `https://serpapi.com/search.json?q=${encodeURIComponent(trimmed)}&api_key=${encodeURIComponent(env.SERPAPI_API_KEY)}&num=5`,
        { signal: combineSignals(signal, 4500) },
      )
      if (res?.ok && typeof res.json === 'function') {
        const json = await res.json().catch(() => ({}))
        const results = normalizeResearchResults((json?.organic_results || []).slice(0, 5).map((r) => ({
          title: r.title,
          url: r.link,
          snippet: decodeXmlOrHtml(r.snippet || ''),
          sourceName: hostDomainLabel(r.link),
          publishedAt: r.date || '',
          provider: 'serpapi',
        })), maxResults)
        if (results.length > 0) {
          return {
            provider: 'serpapi',
            providersUsed: ['serpapi'],
            attemptedProviders,
            failedProviders,
            results,
            liveDataAvailable: true,
            fetchedAt: new Date().toISOString(),
            note: '',
          }
        }
      } else {
        failedProviders.push({ provider: 'serpapi', reason: `HTTP ${res?.status || 'error'}` })
      }
    } catch (err) {
      if (isAbortLike(err, signal)) throw Object.assign(new Error('Request cancelled'), { name: 'AbortError' })
      failedProviders.push({ provider: 'serpapi', reason: err?.message || 'Request failed' })
    }
  }

  // 4. Multi-source public HTTPS aggregation (DuckDuckGo Instant Answer + Google News RSS + Wikipedia Search)
  const runPublicSource = async (name, fn) => {
    attemptedProviders.push(name)
    try {
      const items = await fn()
      return { name, items }
    } catch (err) {
      if (isAbortLike(err, signal)) throw Object.assign(new Error('Request cancelled'), { name: 'AbortError' })
      failedProviders.push({ provider: name, reason: err?.message || 'Unavailable' })
      return { name, items: [] }
    }
  }

  const [ddgOut, newsOut, wikiOut] = await Promise.all([
    runPublicSource('duckduckgo', async () => {
      const res = await fetchImpl(
        `https://api.duckduckgo.com/?q=${encodeURIComponent(trimmed)}&format=json&no_html=1&skip_disambig=1`,
        { signal: combineSignals(signal, 3500) },
      )
      if (!res?.ok || typeof res.json !== 'function') {
        throw new Error(`HTTP ${res?.status || 'error'}`)
      }
      const json = await res.json().catch(() => ({}))
      const items = []
      if (json.AbstractText && isSafeHttpsUrl(json.AbstractURL)) {
        items.push({
          title: json.Heading || trimmed,
          url: json.AbstractURL,
          snippet: json.AbstractText,
          sourceName: json.AbstractSource || hostDomainLabel(json.AbstractURL),
          provider: 'duckduckgo',
        })
      }
      for (const topic of (json.RelatedTopics || []).slice(0, 3)) {
        if (topic?.Text && isSafeHttpsUrl(topic.FirstURL)) {
          items.push({
            title: topic.Text.slice(0, 80),
            url: topic.FirstURL,
            snippet: topic.Text,
            sourceName: hostDomainLabel(topic.FirstURL),
            provider: 'duckduckgo',
          })
        }
      }
      return items
    }),
    runPublicSource('google_news', async () => {
      const res = await fetchImpl(
        `https://news.google.com/rss/search?q=${encodeURIComponent(trimmed)}&hl=en-IN&gl=IN&ceid=IN:en`,
        {
          headers: { Accept: 'application/rss+xml, application/xml, text/xml' },
          signal: combineSignals(signal, 3500),
        },
      )
      if (!res?.ok) throw new Error(`HTTP ${res?.status || 'error'}`)
      if (typeof res.text !== 'function') return []
      const xml = await res.text().catch(() => '')
      return parseGoogleNewsRss(xml, 4)
    }),
    runPublicSource('wikipedia', async () => {
      const endpoint = `https://en.wikipedia.org/w/api.php?action=query&list=search&format=json&formatversion=2&srlimit=3&srsearch=${encodeURIComponent(trimmed)}`
      const res = await fetchImpl(endpoint, {
        headers: { 'User-Agent': 'MAX/2.0 (multi-source research)' },
        signal: combineSignals(signal, 3500),
      })
      if (!res?.ok || typeof res.json !== 'function') {
        throw new Error(`HTTP ${res?.status || 'error'}`)
      }
      const json = await res.json().catch(() => ({}))
      const searchList = Array.isArray(json?.query?.search) ? json.query.search : []
      return searchList.slice(0, 3).map((entry) => {
        const title = String(entry.title || '').trim()
        const url = title ? `https://en.wikipedia.org/wiki/${encodeURIComponent(title.replace(/ /g, '_'))}` : ''
        return {
          title,
          url,
          snippet: decodeXmlOrHtml(entry.snippet || ''),
          sourceName: 'Wikipedia',
          publishedAt: entry.timestamp ? String(entry.timestamp).slice(0, 10) : '',
          provider: 'wikipedia',
        }
      })
    }),
  ])

  if (signal?.aborted) {
    throw Object.assign(new Error('Request cancelled'), { name: 'AbortError' })
  }

  // Prioritize current news + encyclopedic + instant facts without duplicating URLs
  const mergedRaw = [
    ...(ddgOut.items || []),
    ...(newsOut.items || []),
    ...(wikiOut.items || []),
  ]
  const results = normalizeResearchResults(mergedRaw, maxResults)
  const providersUsed = [...new Set(results.map((r) => r.provider))]
  if (results.length > 0) {
    return {
      provider: providersUsed.length === 1 ? providersUsed[0] : 'multi_source',
      providersUsed,
      attemptedProviders,
      failedProviders,
      results,
      liveDataAvailable: true,
      fetchedAt: new Date().toISOString(),
      note: failedProviders.length
        ? `Fallback active (${failedProviders.map((f) => f.provider).join(', ')} unavailable).`
        : '',
    }
  }

  const allFailed = attemptedProviders.length > 0 && failedProviders.length === attemptedProviders.length
  return {
    provider: 'offline_links',
    providersUsed: [],
    attemptedProviders,
    failedProviders,
    results: [],
    liveDataAvailable: false,
    fetchedAt: new Date().toISOString(),
    note: allFailed
      ? 'Live web research providers are currently unreachable; check your internet connection or try again.'
      : 'No direct live web snippets matched this query.',
  }
}

export async function resolveCoordinatesToCity(lat, lon, fetchImpl = globalThis.fetch) {
  if (!Number.isFinite(Number(lat)) || !Number.isFinite(Number(lon)) || typeof fetchImpl !== 'function') {
    return ''
  }
  try {
    const url = `https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${encodeURIComponent(lat)}&lon=${encodeURIComponent(lon)}`
    const res = await fetchImpl(url, {
      headers: { Accept: 'application/json', 'User-Agent': 'MAX/1.0' },
      signal: AbortSignal.timeout(2500),
    })
    if (!res.ok) return ''
    const json = await res.json().catch(() => ({}))
    const addr = json?.address || {}
    return String(addr.city || addr.town || addr.village || addr.state_district || addr.state || '').trim()
  } catch {
    return ''
  }
}

export function detectGeneralResearchQuery(message) {
  const text = String(message || '').trim()
  if (!text) return false
  if (parseBookingIntent(text)) return false
  return /\b(research\b|latest\s+(?:news|version|release|update|score)|current\s+(?:price|weather|score|status|version|release|ceo|president|pm|cm)|search\s+(?:the\s+web|online)|compare\s+(?:tools|frameworks|models|services)|what\s+(?:is|are)\s+the\s+latest|today(?:'s)?\s+(?:news|weather|price|score))\b/i.test(text)
}

export async function fetchGroundingWebContext(message, { env = {}, fetchImpl = globalThis.fetch, signal, force = false } = {}) {
  if (!force && !detectGeneralResearchQuery(message)) {
    return { contextText: '', sources: [], provider: null, providersUsed: [], liveDataAvailable: false }
  }
  const research = await performWebResearch(message, { env, fetchImpl, signal })
  if (!research.results.length) {
    return {
      contextText: research.note ? `\nWeb research note: ${research.note}` : '',
      sources: [],
      provider: research.provider,
      providersUsed: research.providersUsed || [],
      liveDataAvailable: false,
      note: research.note || '',
    }
  }
  const lines = research.results.map((r, i) => {
    const meta = [r.sourceName, r.publishedAt].filter(Boolean).join(', ')
    return `${i + 1}. ${r.title}${meta ? ` [${meta}]` : ''} (${r.url}): ${r.snippet}`
  })
  return {
    contextText: `\n\nLive retrieved web search results (provider: ${research.provider}, retrieved: ${research.fetchedAt}) — cite real Markdown links [Title](url) only from this verified list and include exact source dates/status:\n${lines.join('\n')}`,
    sources: research.results.map((r, idx) => ({
      id: `web-${idx + 1}`,
      name: r.title,
      location: r.url,
      sourceName: r.sourceName,
      publishedAt: r.publishedAt || null,
      provider: r.provider,
    })),
    provider: research.provider,
    providersUsed: research.providersUsed || [],
    liveDataAvailable: true,
    note: research.note || '',
  }
}

export async function handleResearchOrBookingTurn({
  message,
  timeZone = 'UTC',
  location = null,
  env = {},
  fetchImpl = globalThis.fetch,
  signal,
  now = new Date(),
} = {}) {
  let effectiveLocation = location
  if (location && !location.city && location.lat != null && location.lon != null) {
    const resolvedCity = env.NODE_ENV === 'test' && fetchImpl === globalThis.fetch
      ? ''
      : await resolveCoordinatesToCity(location.lat, location.lon, fetchImpl)
    effectiveLocation = {
      ...location,
      city: resolvedCity || `${Number(location.lat).toFixed(3)},${Number(location.lon).toFixed(3)}`,
    }
  }

  const parsed = parseBookingIntent(message, timeZone, effectiveLocation, now)
  if (!parsed) return { handled: false }

  if (parsed.missingDetails.length > 0) {
    return {
      handled: true,
      needsInput: true,
      missingDetails: parsed.missingDetails,
      reply: `Before I compare live ${parsed.category} options${parsed.destination ? ` to **${parsed.destination}**` : ''}, please share your **${parsed.missingDetails.join(' and ')}**${parsed.dateKey ? ` (currently targeting **${parsed.dateKey}**)` : ''}. Once confirmed, I will prepare verified booking search links for comparison and ask before opening any checkout page.`,
      bookingAction: null,
    }
  }

  const options = buildBookingOptions(parsed)
  const searchQuery = [
    parsed.category,
    parsed.origin && parsed.destination ? `${parsed.origin} to ${parsed.destination}` : parsed.city || parsed.rawQuery,
    parsed.dateKey,
  ].filter(Boolean).join(' ')

  const webResearch = env.NODE_ENV === 'test' && fetchImpl === globalThis.fetch
    ? { provider: 'test_skipped', results: [], liveDataAvailable: false, note: 'Live search available via official links below.' }
    : await performWebResearch(searchQuery, { env, fetchImpl, signal })

  const tableRows = options
    .map((o) => `| **${o.provider}** | ${o.focus} | [Search on ${o.provider}](${o.url}) | ${o.note} |`)
    .join('\n')

  const webSection = webResearch.results.length
    ? `\n\n### Live Web Findings (${webResearch.provider})\n${webResearch.results.map((r) => `- [${r.title}](${r.url})${r.snippet ? ` — ${r.snippet.slice(0, 160)}` : ''}`).join('\n')}`
    : ''

  const locationNote = parsed.usedSavedCity
    ? `\n_Using your configured location (**${parsed.origin || parsed.city}**). You can update or override this in Connected apps._`
    : ''

  const reply = [
    `Here are verified **${parsed.category}** comparison options${parsed.origin && parsed.destination ? ` for **${parsed.origin} → ${parsed.destination}**` : parsed.city ? ` in **${parsed.city}**` : ''}${parsed.dateKey && parsed.category !== 'shopping' ? ` on **${parsed.dateKey}**` : ''}:${locationNote}`,
    '',
    '| Provider | Route / Search Scope | Booking / Comparison Link | Availability & Fare Notes |',
    '| --- | --- | --- | --- |',
    tableRows,
    webSection,
    '',
    '> **Live Availability Notice:** Ticket fares, seat counts, and stock levels change in real time. MAX does not invent prices or availability and will never complete any booking or payment without your explicit approval.',
    `> Choose **Approve & Execute** below to open **${options[0].provider}** in your browser so you can review live options and decide.`,
  ].filter(Boolean).join('\n')

  return {
    handled: true,
    needsInput: false,
    parsed,
    options,
    webResearch,
    reply,
    bookingAction: {
      action: 'PREPARE_BOOKING',
      url: options[0].url,
      providerName: options[0].provider,
      summary: `${options[0].provider}: ${options[0].focus}`,
    },
  }
}
