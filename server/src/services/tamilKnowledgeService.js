import { readFileSync } from 'node:fs'

const thirukkuralCorpus = Object.freeze(JSON.parse(
  readFileSync(new URL('../data/thirukkural.json', import.meta.url), 'utf8'),
))

const tamilDigits = Object.freeze({
  '௦': '0',
  '௧': '1',
  '௨': '2',
  '௩': '3',
  '௪': '4',
  '௫': '5',
  '௬': '6',
  '௭': '7',
  '௮': '8',
  '௯': '9',
})

const thirukkuralPattern = /(?:திருக்குறள்|திருக்குரள்|திருக்குறல்|குறள்|thiru+k+u?r+a+l|\bkural\b)/iu
const followUpPattern = /(?:explain|meaning|translate|this one|that one|again|full text|பொருள்|விளக்கம்|விளக்கு|இதை|இதன்|அந்தக் குறள்|artham|porul|vilakkam|tanglish)/iu
const fullCorpusPattern = /(?:\b(?:all|entire|complete|full)\b.*(?:thiru+k+u?r+a+l|kural)|(?:thiru+k+u?r+a+l|kural).*\b(?:all|entire|complete|full)\b|முழு\s*திருக்குறள்|திருக்குறள்\s*முழுவதும்|அனைத்து\s*குறள்)/iu
const topicStopWords = new Set([
  'a', 'about', 'all', 'an', 'and', 'any', 'explain', 'for', 'full', 'give',
  'in', 'know', 'kural', 'me', 'meaning', 'of', 'on', 'one', 'please', 'quote',
  'show', 'some', 'tell', 'the', 'thirukkural', 'thirukural', 'to', 'you',
  'enna', 'enakku', 'pannu', 'porul', 'sollu', 'vilakkam',
  'அனைத்து', 'ஒரு', 'குறள்', 'சொல்லு', 'திருக்குறள்', 'பற்றி', 'பொருள்',
  'முழு', 'விளக்கம்', 'எனக்கு',
])

function normalizeDigits(value) {
  return String(value || '').replace(/[௦-௯]/gu, (digit) => tamilDigits[digit])
}

function normalizedSearchText(value) {
  return normalizeDigits(value)
    .normalize('NFKC')
    .toLocaleLowerCase('en')
    .replace(/[^\p{L}\p{M}\p{N}]+/gu, ' ')
    .trim()
}

function boundedKuralNumber(value) {
  const number = Number(value)
  return Number.isInteger(number) && number >= 1 && number <= thirukkuralCorpus.length
    ? number
    : null
}

export function requestedKuralNumber(message) {
  const text = normalizeDigits(message)
  if (!thirukkuralPattern.test(text)) return null

  if (/(?:\bfirst\b|\b1st\b|முதல்|முதலாம்|ஒன்றாவது)\s*(?:thiru+k+u?r+a+l|kural|குறள்)/iu.test(text) ||
      /(?:thiru+k+u?r+a+l|kural|குறள்)\s*(?:\bfirst\b|\b1st\b|முதல்|முதலாம்|ஒன்றாவது)/iu.test(text)) {
    return 1
  }
  if (/(?:\blast\b|கடைசி)\s*(?:thiru+k+u?r+a+l|kural|குறள்)/iu.test(text) ||
      /(?:thiru+k+u?r+a+l|kural|குறள்)\s*(?:\blast\b|கடைசி)/iu.test(text)) {
    return thirukkuralCorpus.length
  }

  const afterKeyword = text.match(
    /(?:திருக்குறள்|திருக்குரள்|திருக்குறல்|thiru+k+u?r+a+l|kural|குறள்)\s*(?:number|no|எண்)?\s*[#:-]?\s*(\d{1,4})/iu,
  )
  const beforeKeyword = text.match(
    /(\d{1,4})(?:st|nd|rd|th)?\s*(?:வது|ஆம்)?\s*(?:திருக்குறள்|திருக்குரள்|திருக்குறல்|thiru+k+u?r+a+l|kural|குறள்)/iu,
  )
  return boundedKuralNumber(afterKeyword?.[1] || beforeKeyword?.[1])
}

function lastReferencedKuralNumber(history) {
  for (const item of [...(Array.isArray(history) ? history : [])].reverse()) {
    if (item?.role !== 'assistant') continue
    const match = String(item.content || '').match(/திருக்குறள்\s+(\d{1,4})/u)
    const number = boundedKuralNumber(match?.[1])
    if (number) return number
  }
  return null
}

function topicTerms(message) {
  return normalizedSearchText(message)
    .split(/\s+/u)
    .filter((term) => term.length >= 2 && !topicStopWords.has(term))
    .slice(0, 8)
}

function searchableKural(kural) {
  return normalizedSearchText([
    kural.line1,
    kural.line2,
    kural.translation,
    kural.explanation,
    kural.transliteration1,
    kural.transliteration2,
    kural.sectionTamil,
    kural.sectionEnglish,
    kural.chapterGroupTamil,
    kural.chapterGroupEnglish,
    kural.chapterTamil,
    kural.chapterEnglish,
  ].join(' '))
}

const thirukkuralSearchIndex = Object.freeze(thirukkuralCorpus.map((kural) => ({
  kural,
  searchable: searchableKural(kural),
  chapter: normalizedSearchText(`${kural.chapterTamil} ${kural.chapterEnglish}`),
  verse: normalizedSearchText(`${kural.line1} ${kural.line2}`),
})))

export function searchThirukkural(message, limit = 3) {
  const terms = topicTerms(message)
  if (!terms.length) return []
  return thirukkuralSearchIndex
    .map(({ kural, searchable, chapter, verse }) => {
      const score = terms.reduce((total, term) => total +
        (chapter.includes(term) ? 12 : 0) +
        (verse.includes(term) ? 8 : 0) +
        (searchable.includes(term) ? 3 : 0), 0)
      return { kural, score }
    })
    .filter((item) => item.score > 0)
    .sort((left, right) => right.score - left.score || left.kural.number - right.kural.number)
    .slice(0, Math.max(1, Math.min(5, limit)))
    .map((item) => item.kural)
}

function userLanguageStyle(message) {
  if (/[\u0B80-\u0BFF]/u.test(message)) return 'tamil'
  if (/\b(?:nanba|enna|enakku|epdi|iruk|pannu|porul|sollu|venum|vilakkam)\b/iu.test(message)) return 'thanglish'
  return 'english'
}

function kuralIntro(style, userName = '') {
  const name = String(userName || '').trim()
  if (style === 'tamil') return `${name ? `${name}, ` : ''}சரிபார்க்கப்பட்ட குறள் இதோ:`
  if (style === 'thanglish') return `${name ? `${name}, ` : ''}kandippa — verified Kural idho:`
  return `${name ? `${name}, h` : 'H'}ere is the verified Kural:`
}

function formatKural(kural, message, userName = '') {
  const style = userLanguageStyle(message)
  const transliteration = style === 'tamil'
    ? ''
    : `\n\n**Transliteration:** ${kural.transliteration1} / ${kural.transliteration2}`
  return `${kuralIntro(style, userName)}

## திருக்குறள் ${kural.number} — ${kural.chapterTamil}

> ${kural.line1}  
> ${kural.line2}
${transliteration}

**English meaning:** ${kural.explanation || kural.translation}

**Section:** ${kural.sectionTamil} · **Chapter:** ${kural.chapterTamil}

_Quoted from MAX's verified local 1,330-couplet corpus._`
}

function formatTopicResults(kurals, message, userName = '') {
  const style = userLanguageStyle(message)
  const intro = style === 'tamil'
    ? `${userName ? `${userName}, ` : ''}இந்தத் தலைப்புக்கு பொருந்தும் சரிபார்க்கப்பட்ட குறள்கள்:`
    : style === 'thanglish'
      ? `${userName ? `${userName}, ` : ''}indha topic-ku match aagura verified Kurals:`
      : `${userName ? `${userName}, h` : 'H'}ere are verified Kurals that match that topic:`
  return `${intro}\n\n${kurals.map((kural) => `### திருக்குறள் ${kural.number} — ${kural.chapterTamil}

> ${kural.line1}  
> ${kural.line2}

**Meaning:** ${kural.explanation || kural.translation}`).join('\n\n')}\n\n_Quoted from MAX's verified local Thirukkural corpus._`
}

function overviewReply(message, userName = '', fullRequested = false) {
  const style = userLanguageStyle(message)
  const prefix = userName ? `${userName}, ` : ''
  if (style === 'tamil') {
    return `${prefix}திருக்குறளில் 133 அதிகாரங்களாகப் பிரிக்கப்பட்ட 1,330 குறட்பாக்கள் உள்ளன: அறம், பொருள், இன்பம். ${fullRequested ? '1,330 குறள்களையும் ஒரே பதிலில் கொட்டாமல், தவறில்லாமல் தேடிக் கொடுக்கிறேன்.' : 'இனி குறளை AI நினைவிலிருந்து உருவாக்காமல், சரிபார்க்கப்பட்ட உள்ளூர் தொகுப்பிலிருந்து தருகிறேன்.'}

“குறள் 1”, “நட்பு பற்றிய குறள்”, அல்லது “குறள் 391 பொருள்” என்று கேளுங்கள்.`
  }
  if (style === 'thanglish') {
    return `${prefix}Thirukkural-la 133 chapters-oda 1,330 Kurals irukku: Aram, Porul, Inbam. ${fullRequested ? '1,330-ai ore reply-la dump pannaama, number/chapter/topic-wise correct-a tharen.' : 'Inime Kural text-ai AI memory-la guess pannaama verified local corpus-la irundhu tharen.'}

“Kural 1”, “natpu pathi oru Kural”, or “Kural 391 meaning” nu kelunga.`
  }
  return `${prefix}the Thirukkural contains 1,330 couplets across 133 chapters in Virtue, Wealth, and Love. ${fullRequested ? 'Rather than dumping all 1,330 into one reply, I can return them accurately by number, chapter, or topic.' : 'MAX now quotes it from a verified local corpus instead of recreating verses from AI memory.'}

Try “Kural 1”, “a Kural about friendship”, or “explain Kural 391”.`
}

export function thirukkuralKnowledgeReply(message, history = [], context = {}) {
  const text = String(message || '').trim()
  const directQuery = thirukkuralPattern.test(text)
  const referencedNumber = !directQuery && followUpPattern.test(text)
    ? lastReferencedKuralNumber(history)
    : null
  if (!directQuery && !referencedNumber) return null

  const number = requestedKuralNumber(text) || referencedNumber
  if (number) return formatKural(thirukkuralCorpus[number - 1], text, context.userName)

  const fullRequested = fullCorpusPattern.test(text)
  if (!fullRequested) {
    const matches = searchThirukkural(text)
    if (matches.length) return formatTopicResults(matches, text, context.userName)
  }
  return overviewReply(text, context.userName, fullRequested)
}

export function thirukkuralCorpusSummary() {
  return {
    count: thirukkuralCorpus.length,
    first: thirukkuralCorpus[0],
    last: thirukkuralCorpus.at(-1),
  }
}

export function conversationToneHint(message) {
  const text = normalizedSearchText(message)
  if (/(?:suicide|kill myself|self harm|want to die|தற்கொலை|சாகணும்)/iu.test(text)) return 'possible crisis: respond safely, seriously, and supportively'
  if (/(?:lonely|alone|thanimai|thaniya|தனிமை|தனியா)/iu.test(text)) return 'lonely: offer warm company and a gentle check-in'
  if (/(?:sad|upset|feeling low|down today|kastam|kashtam|கவலை|சோகம்|கஷ்டம்)/iu.test(text)) return 'discouraged: acknowledge briefly and encourage without clichés'
  if (/(?:stress|stressed|tension|worried|frustrated|angry|annoyed|கோபம்|டென்ஷன்|எரிச்சல்)/iu.test(text)) return 'stressed or frustrated: be calm, validating, and solution-focused'
  if (/(?:bored|bore|adikudhu|roast me|joke|funny|kalai|கலாயி)/iu.test(text)) return 'playful or bored: warm wit and light humor fit naturally'
  if (/(?:happy|excited|awesome|super|semma|சந்தோஷம்|மகிழ்ச்சி)/iu.test(text)) return 'positive: share the energy briefly'
  return 'neutral: stay warm and natural without forcing emotion'
}
