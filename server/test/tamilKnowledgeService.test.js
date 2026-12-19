import test from 'node:test'
import assert from 'node:assert/strict'
import {
  conversationToneHint,
  requestedKuralNumber,
  searchThirukkural,
  thirukkuralCorpusSummary,
  thirukkuralKnowledgeReply,
} from '../src/services/tamilKnowledgeService.js'

test('local Thirukkural corpus contains all 1,330 couplets with correct boundaries', () => {
  const summary = thirukkuralCorpusSummary()
  assert.equal(summary.count, 1330)
  assert.equal(summary.first.number, 1)
  assert.equal(summary.first.line1, 'அகர முதல எழுத்தெல்லாம் ஆதி')
  assert.equal(summary.first.line2, 'பகவன் முதற்றே உலகு.')
  assert.equal(summary.last.number, 1330)
})

test('known source encoding damage is corrected in the local corpus', () => {
  const reply = thirukkuralKnowledgeReply('குறள் 599')
  assert.match(reply, /வெரூஉம் புலிதாக் குறின்\./)
  assert.doesNotMatch(reply, /஦வ்ருஉம்/)
})

test('numbered Thirukkural questions use exact local text instead of model memory', () => {
  const reply = thirukkuralKnowledgeReply('Tell me the full Kural 1', [], { userName: 'Sundhar' })
  assert.match(reply, /திருக்குறள் 1/)
  assert.match(reply, /அகர முதல எழுத்தெல்லாம் ஆதி/)
  assert.match(reply, /பகவன் முதற்றே உலகு\./)
  assert.doesNotMatch(reply, /அந்தணன் முதல் மக்களுக்கு/)
  assert.match(reply, /Sundhar/)
})

test('Tamil digits and first or last phrases resolve to bounded Kural numbers', () => {
  assert.equal(requestedKuralNumber('குறள் ௩௯௧ பொருள்'), 391)
  assert.equal(requestedKuralNumber('first Thirukkural'), 1)
  assert.equal(requestedKuralNumber('கடைசி குறள்'), 1330)
  assert.equal(requestedKuralNumber('Kural 2000'), null)
})

test('asking for the complete work does not guess a single couplet', () => {
  const reply = thirukkuralKnowledgeReply('tell full thirukkural')
  assert.match(reply, /1,330/)
  assert.match(reply, /number, chapter, or topic/i)
  assert.doesNotMatch(reply, /திருக்குறள் 1 —/)
})

test('topic search uses Tamil and English chapter metadata', () => {
  const tamil = searchThirukkural('நட்பு பற்றிய குறள்')
  const english = searchThirukkural('a Kural about friendship')
  assert.ok(tamil.length > 0)
  assert.ok(english.length > 0)
  assert.equal(tamil[0].chapterTamil, 'நட்பு')
  assert.equal(english[0].chapterEnglish, 'Friendship')
})

test('a meaning follow-up reuses the last grounded Kural reference', () => {
  const reply = thirukkuralKnowledgeReply('explain this one', [{
    role: 'assistant',
    content: '## திருக்குறள் 391 — கல்வி',
  }])
  assert.match(reply, /திருக்குறள் 391/)
  assert.match(reply, /கற்க கசடறக் கற்பவை/)
})

test('conversation tone hints recognize English, Tamil, and Tanglish emotion', () => {
  assert.match(conversationToneHint('I feel lonely today'), /lonely/)
  assert.match(conversationToneHint('romba tension ah irukku'), /stressed/)
  assert.match(conversationToneHint('எனக்கு இன்று சந்தோஷம்'), /positive/)
  assert.match(conversationToneHint('normal factual question'), /neutral/)
})
