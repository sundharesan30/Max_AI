const BLOCKED_SHELL_TARGETS = new Set([
  'powershell',
  'powershell.exe',
  'pwsh',
  'pwsh.exe',
  'windows powershell',
  'cmd',
  'cmd.exe',
  'command prompt',
  'bash',
  'bash.exe',
  'sh',
  'wscript',
  'cscript',
  'mshta',
  'regedit',
  'diskpart',
  'runas',
  'taskkill',
])

const CANONICAL_WEBSITES = Object.freeze({
  jiohotstar: { url: 'https://www.jiohotstar.com/', label: 'JioHotstar' },
  'jio hotstar': { url: 'https://www.jiohotstar.com/', label: 'JioHotstar' },
  hotstar: { url: 'https://www.jiohotstar.com/', label: 'JioHotstar' },
  'disney hotstar': { url: 'https://www.jiohotstar.com/', label: 'JioHotstar' },
  'disney+ hotstar': { url: 'https://www.jiohotstar.com/', label: 'JioHotstar' },
  youtube: { url: 'https://www.youtube.com/', label: 'YouTube' },
  yt: { url: 'https://www.youtube.com/', label: 'YouTube' },
  google: { url: 'https://www.google.com/', label: 'Google' },
  gmail: { url: 'https://mail.google.com/', label: 'Gmail' },
  'google drive': { url: 'https://drive.google.com/', label: 'Google Drive' },
  drive: { url: 'https://drive.google.com/', label: 'Google Drive' },
  'google docs': { url: 'https://docs.google.com/', label: 'Google Docs' },
  'google sheets': { url: 'https://sheets.google.com/', label: 'Google Sheets' },
  'google maps': { url: 'https://maps.google.com/', label: 'Google Maps' },
  maps: { url: 'https://maps.google.com/', label: 'Google Maps' },
  instagram: { url: 'https://www.instagram.com/', label: 'Instagram' },
  insta: { url: 'https://www.instagram.com/', label: 'Instagram' },
  github: { url: 'https://github.com/', label: 'GitHub' },
  chatgpt: { url: 'https://chatgpt.com/', label: 'ChatGPT' },
  'chat gpt': { url: 'https://chatgpt.com/', label: 'ChatGPT' },
  claude: { url: 'https://claude.ai/', label: 'Claude' },
  gemini: { url: 'https://gemini.google.com/', label: 'Google Gemini' },
  perplexity: { url: 'https://www.perplexity.ai/', label: 'Perplexity' },
  amazon: { url: 'https://www.amazon.in/', label: 'Amazon' },
  flipkart: { url: 'https://www.flipkart.com/', label: 'Flipkart' },
  netflix: { url: 'https://www.netflix.com/', label: 'Netflix' },
  'prime video': { url: 'https://www.primevideo.com/', label: 'Prime Video' },
  'amazon prime': { url: 'https://www.primevideo.com/', label: 'Prime Video' },
  spotify: { url: 'https://open.spotify.com/', label: 'Spotify' },
  whatsapp: { url: 'https://web.whatsapp.com/', label: 'WhatsApp' },
  linkedin: { url: 'https://www.linkedin.com/', label: 'LinkedIn' },
  twitter: { url: 'https://x.com/', label: 'X' },
  x: { url: 'https://x.com/', label: 'X' },
  reddit: { url: 'https://www.reddit.com/', label: 'Reddit' },
  facebook: { url: 'https://www.facebook.com/', label: 'Facebook' },
  canva: { url: 'https://www.canva.com/', label: 'Canva' },
  figma: { url: 'https://www.figma.com/', label: 'Figma' },
  notion: { url: 'https://www.notion.so/', label: 'Notion' },
  discord: { url: 'https://discord.com/app', label: 'Discord' },
  telegram: { url: 'https://web.telegram.org/', label: 'Telegram' },
  slack: { url: 'https://app.slack.com/', label: 'Slack' },
  zoom: { url: 'https://zoom.us/', label: 'Zoom' },
  wikipedia: { url: 'https://www.wikipedia.org/', label: 'Wikipedia' },
  stackoverflow: { url: 'https://stackoverflow.com/', label: 'Stack Overflow' },
  'stack overflow': { url: 'https://stackoverflow.com/', label: 'Stack Overflow' },
  leetcode: { url: 'https://leetcode.com/', label: 'LeetCode' },
  swiggy: { url: 'https://www.swiggy.com/', label: 'Swiggy' },
  zomato: { url: 'https://www.zomato.com/', label: 'Zomato' },
  bookmyshow: { url: 'https://in.bookmyshow.com/', label: 'BookMyShow' },
  irctc: { url: 'https://www.irctc.co.in/', label: 'IRCTC' },
  makemytrip: { url: 'https://www.makemytrip.com/', label: 'MakeMyTrip' },
  redbus: { url: 'https://www.redbus.in/', label: 'redBus' },
  outlook: { url: 'https://outlook.live.com/', label: 'Outlook' },
  word: { url: 'https://word.cloud.microsoft/', label: 'Microsoft Word' },
  'microsoft word': { url: 'https://word.cloud.microsoft/', label: 'Microsoft Word' },
  'ms word': { url: 'https://word.cloud.microsoft/', label: 'Microsoft Word' },
  excel: { url: 'https://excel.cloud.microsoft/', label: 'Microsoft Excel' },
  'microsoft excel': { url: 'https://excel.cloud.microsoft/', label: 'Microsoft Excel' },
  'ms excel': { url: 'https://excel.cloud.microsoft/', label: 'Microsoft Excel' },
  powerpoint: { url: 'https://powerpoint.cloud.microsoft/', label: 'Microsoft PowerPoint' },
  'microsoft powerpoint': { url: 'https://powerpoint.cloud.microsoft/', label: 'Microsoft PowerPoint' },
  ppt: { url: 'https://powerpoint.cloud.microsoft/', label: 'Microsoft PowerPoint' },
  sonyliv: { url: 'https://www.sonyliv.com/', label: 'SonyLIV' },
  zee5: { url: 'https://www.zee5.com/', label: 'ZEE5' },
  jiocinema: { url: 'https://www.jiohotstar.com/', label: 'JioHotstar' },
})

const KNOWN_DESKTOP_APP_SYNONYMS = Object.freeze({
  calculator: 'calculator',
  calc: 'calculator',
  notepad: 'notepad',
  'file explorer': 'file explorer',
  explorer: 'file explorer',
  'my files': 'file explorer',
  'windows settings': 'settings',
  settings: 'settings',
  'visual studio code': 'vscode',
  'vs code': 'vscode',
  vscode: 'vscode',
  'google chrome': 'Google Chrome',
  chrome: 'Google Chrome',
  'microsoft edge': 'Microsoft Edge',
  edge: 'Microsoft Edge',
  firefox: 'Firefox',
  'mozilla firefox': 'Firefox',
  browser: 'browser',
  'default browser': 'browser',
  'web browser': 'browser',
  'microsoft word': 'Word',
  'ms word': 'Word',
  word: 'Word',
  'microsoft excel': 'Excel',
  'ms excel': 'Excel',
  excel: 'Excel',
  'microsoft powerpoint': 'PowerPoint',
  'ms powerpoint': 'PowerPoint',
  powerpoint: 'PowerPoint',
  ppt: 'PowerPoint',
  'microsoft outlook': 'Outlook',
  outlook: 'Outlook',
  whatsapp: 'WhatsApp',
  'whats app': 'WhatsApp',
  spotify: 'Spotify',
  vlc: 'VLC media player',
  'vlc media player': 'VLC media player',
  paint: 'Paint',
  mspaint: 'Paint',
  chatgpt: 'ChatGPT',
  discord: 'Discord',
  telegram: 'Telegram',
  zoom: 'Zoom',
  slack: 'Slack',
  notion: 'Notion',
  figma: 'Figma',
  obsidian: 'Obsidian',
  steam: 'Steam',
  docker: 'Docker Desktop',
  'docker desktop': 'Docker Desktop',
  capcut: 'CapCut',
  antigravity: 'Antigravity',
})

const SYSTEM_DESKTOP_ONLY = new Set([
  'calculator',
  'notepad',
  'file explorer',
  'settings',
  'vscode',
  'Paint',
  'VLC media player',
  'Docker Desktop',
  'Antigravity',
])

const DISPLAY_NAME_OVERRIDES = Object.freeze({
  vscode: 'Visual Studio Code',
  calculator: 'Calculator',
  notepad: 'Notepad',
  'file explorer': 'File Explorer',
  settings: 'Windows Settings',
  Word: 'Microsoft Word',
  Excel: 'Microsoft Excel',
  PowerPoint: 'Microsoft PowerPoint',
  Outlook: 'Microsoft Outlook',
})

const BROWSER_TARGETS = new Set([
  'browser',
  'Google Chrome',
  'Microsoft Edge',
  'Firefox',
])

const DISAMBIGUATED_SITE_SEARCH_PATTERNS = {
  youtube: (q) => `https://www.youtube.com/results?search_query=${encodeURIComponent(q)}`,
  google: (q) => `https://www.google.com/search?q=${encodeURIComponent(q)}`,
  github: (q) => `https://github.com/search?q=${encodeURIComponent(q)}`,
  amazon: (q) => `https://www.amazon.in/s?k=${encodeURIComponent(q)}`,
  flipkart: (q) => `https://www.flipkart.com/search?q=${encodeURIComponent(q)}`,
  spotify: (q) => `https://open.spotify.com/search/${encodeURIComponent(q)}`,
  wikipedia: (q) => `https://en.wikipedia.org/wiki/Special:Search?search=${encodeURIComponent(q)}`,
  reddit: (q) => `https://www.reddit.com/search/?q=${encodeURIComponent(q)}`,
}

const PHONETIC_TARGET_CORRECTIONS = Object.freeze({
  astar: 'jiohotstar',
  hotstor: 'hotstar',
  giohostar: 'jiohotstar',
  jiohostar: 'jiohotstar',
  jioorstar: 'jiohotstar',
  jiohotstor: 'jiohotstar',
  yotube: 'youtube',
  utube: 'youtube',
  whatsap: 'whatsapp',
  watsapp: 'whatsapp',
  watsap: 'whatsapp',
  spotfy: 'spotify',
  spoitfy: 'spotify',
  vscod: 'vscode',
  vscoad: 'vscode',
  gogle: 'google',
  chagpt: 'chatgpt',
  instgram: 'instagram',
})

const resolvedWebsiteCache = new Map()

function damerauLevenshtein(a, b) {
  const s = String(a || '')
  const t = String(b || '')
  const m = s.length
  const n = t.length
  if (!m) return n
  if (!n) return m
  const dp = Array.from({ length: m + 1 }, () => new Array(n + 1).fill(0))
  for (let i = 0; i <= m; i += 1) dp[i][0] = i
  for (let j = 0; j <= n; j += 1) dp[0][j] = j
  for (let i = 1; i <= m; i += 1) {
    for (let j = 1; j <= n; j += 1) {
      const cost = s[i - 1] === t[j - 1] ? 0 : 1
      let val = Math.min(dp[i - 1][j] + 1, dp[i][j - 1] + 1, dp[i - 1][j - 1] + cost)
      if (i > 1 && j > 1 && s[i - 1] === t[j - 2] && s[i - 2] === t[j - 1]) {
        val = Math.min(val, dp[i - 2][j - 2] + 1)
      }
      dp[i][j] = val
    }
  }
  return dp[m][n]
}

function compactPhoneticKey(value) {
  return String(value || '')
    .toLowerCase()
    .replace(/^gio\b/i, 'jio')
    .replace(/ph/g, 'f')
    .replace(/[^a-z0-9]/g, '')
    .replace(/(.)\1+/g, '$1')
}

export function resolveKnownTargetFuzzy(target) {
  const clean = normalizeTargetText(target).toLowerCase().replace(/\s+/g, ' ')
  if (!clean || isBlockedShellApplication(clean)) return null
  if (CANONICAL_WEBSITES[clean] || KNOWN_DESKTOP_APP_SYNONYMS[clean]) return clean

  const compact = clean.replace(/[^a-z0-9]/g, '')
  const phonetic = compactPhoneticKey(clean)
  const aliased = PHONETIC_TARGET_CORRECTIONS[compact] || PHONETIC_TARGET_CORRECTIONS[phonetic]
  if (aliased && !isBlockedShellApplication(aliased)) return aliased

  if (compact.length < 5) return null
  const knownKeys = [...new Set([
    ...Object.keys(CANONICAL_WEBSITES),
    ...Object.keys(KNOWN_DESKTOP_APP_SYNONYMS),
  ])].filter((k) => !isBlockedShellApplication(k))

  let bestKey = null
  let bestDist = Infinity
  for (const candidate of knownKeys) {
    const candidateCompact = candidate.replace(/[^a-z0-9]/g, '')
    if (candidateCompact.length < 4) continue
    const maxDist = Math.min(2, Math.floor(Math.min(compact.length, candidateCompact.length) / 3))
    if (Math.abs(compact.length - candidateCompact.length) > maxDist) continue
    const dist = Math.min(
      damerauLevenshtein(compact, candidateCompact),
      damerauLevenshtein(phonetic, compactPhoneticKey(candidate)),
    )
    if (dist <= maxDist && dist < bestDist) {
      bestDist = dist
      bestKey = candidate
    }
  }
  return bestKey
}

export function normalizeTargetText(value) {
  return String(value || '')
    .trim()
    .replace(/^["“']+|["”']+$/g, '')
    .replace(/^(?:the|my|a|an)\s+/i, '')
    .replace(/\s+(?:app|application|software|program|website|site|web\s+page|page)$/i, '')
    .replace(/[.!?]+$/g, '')
    .trim()
}

export function isBlockedShellApplication(value) {
  const clean = String(value || '').toLowerCase().trim()
  if (!clean) return false
  if (BLOCKED_SHELL_TARGETS.has(clean)) return true
  return /\b(?:powershell|pwsh|cmd\.exe|command prompt|wscript|cscript|mshta|regedit|diskpart|taskkill)\b/i.test(clean)
}

export function extractExplicitHttpsUrl(value) {
  const raw = String(value || '').trim().replace(/[.!?]+$/g, '')
  if (/^https?:\/\/[a-z0-9.-]+\.[a-z]{2,}(?:\/[^\s]*)?$/i.test(raw)) {
    const url = new URL(raw.startsWith('http://') ? `https://${raw.slice(7)}` : raw)
    return url.toString()
  }
  if (/^(?:www\.)?[a-z0-9-]+(?:\.[a-z0-9-]+)+(?::\d+)?(?:\/[^\s]*)?$/i.test(raw) && !/\.(?:exe|lnk|pdf|docx?|xlsx?|pptx?|txt|js|py|json)$/i.test(raw)) {
    try {
      const url = new URL(`https://${raw}`)
      if (url.hostname.includes('.')) return url.toString()
    } catch {
      return null
    }
  }
  return null
}

export function lookupCanonicalWebsite(target) {
  const clean = normalizeTargetText(target).toLowerCase().replace(/\s+/g, ' ')
  if (CANONICAL_WEBSITES[clean]) return CANONICAL_WEBSITES[clean]
  const fuzzyKey = resolveKnownTargetFuzzy(clean)
  return fuzzyKey ? (CANONICAL_WEBSITES[fuzzyKey] || null) : null
}

/**
 * Resolves an arbitrary website name safely into a verified HTTPS URL without
 * requiring manual allowlist entries. Uses explicit domain parsing, canonical sites,
 * and live DuckDuckGo / HTTPS verification when online.
 */
export async function resolveWebsiteUrlDynamic(target, { fetchImpl = globalThis.fetch, signal } = {}) {
  const clean = normalizeTargetText(target)
  if (!clean || isBlockedShellApplication(clean)) return null

  const explicitUrl = extractExplicitHttpsUrl(clean)
  if (explicitUrl) {
    return { url: explicitUrl, label: new URL(explicitUrl).hostname.replace(/^www\./, ''), verified: true }
  }

  const canonical = lookupCanonicalWebsite(clean)
  if (canonical) {
    return { url: canonical.url, label: canonical.label, verified: true }
  }

  const lowerKey = clean.toLowerCase()
  if (SYSTEM_DESKTOP_ONLY.has(KNOWN_DESKTOP_APP_SYNONYMS[lowerKey] || lowerKey)) {
    return null
  }

  if (resolvedWebsiteCache.has(lowerKey)) {
    return resolvedWebsiteCache.get(lowerKey)
  }

  if (typeof fetchImpl !== 'function') return null

  // Try DuckDuckGo Instant Answer API first (structured Official Website / AbstractURL / Results)
  try {
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), 2500)
    const activeSignal = signal || controller.signal
    const ddgRes = await fetchImpl(
      `https://api.duckduckgo.com/?q=${encodeURIComponent(clean)}&format=json&no_redirect=1&no_html=1`,
      { signal: activeSignal, headers: { 'Accept-Language': 'en-US,en;q=0.9' } },
    )
    clearTimeout(timer)
    if (ddgRes?.ok) {
      const data = await ddgRes.json().catch(() => null)
      const candidates = [
        ...(Array.isArray(data?.Results) ? data.Results.map((r) => r?.FirstURL) : []),
        data?.AbstractURL,
      ].filter((u) => typeof u === 'string' && u.startsWith('https://'))
      const nonWiki = candidates.find((u) => !/wikipedia\.org/i.test(u))
      const chosen = nonWiki || candidates[0]
      if (chosen) {
        const result = { url: chosen, label: clean, verified: true }
        resolvedWebsiteCache.set(lowerKey, result)
        return result
      }
    }
  } catch {
    // Continue to direct HTTPS domain probe fallback
  }

  // Fallback for single brand names (e.g., "Cricbuzz", "CodePen"): verify live HTTPS reachability
  const slug = lowerKey.replace(/[^a-z0-9]/g, '')
  if (slug.length >= 3 && slug.length <= 40 && !clean.includes(' ')) {
    for (const candidateHost of [`https://www.${slug}.com/`, `https://${slug}.com/`, `https://${slug}.org/`]) {
      try {
        const controller = new AbortController()
        const timer = setTimeout(() => controller.abort(), 2000)
        const headRes = await fetchImpl(candidateHost, {
          method: 'HEAD',
          redirect: 'follow',
          signal: signal || controller.signal,
        })
        clearTimeout(timer)
        if (headRes && (headRes.ok || (headRes.status >= 300 && headRes.status < 405))) {
          const finalUrl = headRes.url && headRes.url.startsWith('https://') ? headRes.url : candidateHost
          const result = { url: finalUrl, label: clean, verified: true }
          resolvedWebsiteCache.set(lowerKey, result)
          return result
        }
      } catch {
        // Try next candidate
      }
    }
  }

  return null
}

/**
 * Parses universal natural-language open/switch/search requests across English and Tanglish
 * into a structured app or website action target.
 */
export function parseUniversalLaunchIntent(message) {
  const raw = String(message || '').trim()
  if (!raw) return null

  // Guard against filesystem/folder/code requests belonging to dedicated handlers
  if (/^[a-z]:\\|^\/|^~/i.test(raw)) return null

  // Compound: "Open Chrome and search for Java tutorials" / "Open Chrome and go to github.com"
  const browserSearchMatch = raw.match(
    /^(?:please\s+)?(?:open|launch|start|use)\s+(?:the\s+|my\s+)?(google\s+chrome|chrome|microsoft\s+edge|edge|firefox|mozilla\s+firefox|default\s+browser|web\s+browser|browser)\s+(?:and\s+then|and|then|to)\s+(?:(?:search|look\s+up|find)(?:\s+for)?\s+(.+)|(?:open|go\s+to|visit|navigate\s+to)\s+(.+))[.!]?$/i,
  )
  if (browserSearchMatch) {
    const rawBrowser = browserSearchMatch[1].toLowerCase().trim()
    const browserApp = KNOWN_DESKTOP_APP_SYNONYMS[rawBrowser] || 'browser'
    const searchQuery = browserSearchMatch[2]?.trim()
    const navTarget = browserSearchMatch[3]?.trim()
    if (searchQuery) {
      return {
        kind: 'browser_search',
        browser: browserApp,
        query: searchQuery,
        url: `https://www.google.com/search?q=${encodeURIComponent(searchQuery)}`,
      }
    }
    if (navTarget) {
      const explicit = extractExplicitHttpsUrl(navTarget) || lookupCanonicalWebsite(navTarget)?.url
      return {
        kind: 'browser_navigate',
        browser: browserApp,
        target: normalizeTargetText(navTarget),
        url: explicit || null,
      }
    }
  }

  // In-site search: "Search GitHub for express" / "Open Spotify and search for Anirudh" / "Open Spotify and play my playlist"
  const inSiteSearch = raw.match(
    /^(?:please\s+)?(?:open|go\s+to)\s+(?:the\s+)?(github|google|amazon|flipkart|spotify|wikipedia|reddit)\s+(?:and\s+then|and|then|to)\s+(?:search(?:\s+for)?|find|look\s+up|play)\s+(.+?)[.!]?$/i,
  ) || raw.match(
    /^(?:please\s+)?search\s+(?:on\s+|in\s+)?(github|amazon|flipkart|spotify|wikipedia|reddit)\s+(?:for\s+)?(.+?)[.!]?$/i,
  )
  if (inSiteSearch) {
    const siteKey = inSiteSearch[1].toLowerCase().trim()
    const query = inSiteSearch[2].trim()
    const builder = DISAMBIGUATED_SITE_SEARCH_PATTERNS[siteKey]
    if (builder && query) {
      return {
        kind: 'website_search',
        siteKey,
        query,
        url: builder(query),
        label: `${CANONICAL_WEBSITES[siteKey]?.label || siteKey} search for “${query}”`,
      }
    }
  }

  // Tanglish: "<target> open pannu" / "indha app <target> open pannu" / "Max, YouTube open pannu"
  const tanglishMatch = raw.match(
    /^(?:(?:indha|intha|en|ennoda)\s+)?(?:(?:app(?:lication)?|website|site)\s+)?(.+?)\s+(?:open|launch|start)\s+pannu(?:nga)?[.!]?$/i,
  )
  if (tanglishMatch) {
    const cleaned = normalizeTargetText(tanglishMatch[1])
    if (!cleaned || /^(?:file|folder|doc(?:ument)?|project)$/i.test(cleaned)) return null
    if (/\b(?:file|folder|doc(?:ument)?|project)\b/i.test(tanglishMatch[1]) && /^[a-z]:\\|^\/|^~/i.test(cleaned)) {
      return null
    }
    return classifyLaunchTarget(cleaned)
  }

  // English: "Open <target>" / "Launch <target>" / "Start <target>" / "Switch to <target>"
  const openMatch = raw.match(/^(?:please\s+)?(?:open|launch|start|visit|go\s+to|navigate\s+to|switch\s+to)\s+(.+?)[.!]?$/i)
  if (openMatch) {
    const candidateRaw = openMatch[1].trim()
    // Exclude non-app phrases like "open my file", "open folder X", "open my project"
    if (/^(?:the\s+|my\s+)?(?:file|folder|directory|project)\b/i.test(candidateRaw) && !/\b(?:file\s+explorer|vs\s*code)\b/i.test(candidateRaw)) {
      return null
    }
    if (/^[a-z]:\\|^\/|^~/i.test(candidateRaw)) return null
    // Special case: "Open my VS Code project"
    if (/^(?:the\s+|my\s+)?(?:vs\s*code|vscode|visual\s+studio\s+code)\s+project$/i.test(candidateRaw)) {
      return { kind: 'vscode_project' }
    }
    return classifyLaunchTarget(candidateRaw)
  }

  return null
}

export function classifyLaunchTarget(rawTarget) {
  const cleaned = normalizeTargetText(rawTarget)
  if (!cleaned) return null
  if (isBlockedShellApplication(cleaned)) {
    return { kind: 'blocked_shell', target: cleaned }
  }

  const lower = cleaned.toLowerCase().replace(/\s+/g, ' ')
  const explicitUrl = extractExplicitHttpsUrl(rawTarget)
  if (explicitUrl) {
    return {
      kind: 'website',
      target: cleaned,
      url: explicitUrl,
      label: new URL(explicitUrl).hostname.replace(/^www\./, ''),
    }
  }

  const mappedApp = KNOWN_DESKTOP_APP_SYNONYMS[lower]
    || KNOWN_DESKTOP_APP_SYNONYMS[resolveKnownTargetFuzzy(lower) || '']
  const canonicalSite = lookupCanonicalWebsite(lower)

  if (BROWSER_TARGETS.has(mappedApp)) {
    return {
      kind: 'application',
      application: mappedApp === 'browser' ? 'browser' : mappedApp,
      displayName: mappedApp === 'browser' ? 'your default browser' : mappedApp,
      fallbackUrl: 'https://www.google.com/',
    }
  }

  // Pure web destinations (Google, GitHub, Instagram, Amazon, etc.) unless an explicit app synonym prefers local first
  if (canonicalSite && !mappedApp) {
    return {
      kind: 'hybrid',
      application: canonicalSite.label,
      displayName: canonicalSite.label,
      fallbackUrl: canonicalSite.url,
    }
  }

  return {
    kind: mappedApp && SYSTEM_DESKTOP_ONLY.has(mappedApp) ? 'application' : 'hybrid',
    application: mappedApp || cleaned,
    displayName: DISPLAY_NAME_OVERRIDES[mappedApp] || mappedApp || cleaned,
    fallbackUrl: canonicalSite?.url || null,
  }
}

export {
  BLOCKED_SHELL_TARGETS,
  CANONICAL_WEBSITES,
  KNOWN_DESKTOP_APP_SYNONYMS,
}
