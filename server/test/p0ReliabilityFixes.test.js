import test from 'node:test'
import assert from 'node:assert/strict'
import { deterministicProposal, normalizeAssistantCommand } from '../src/services/assistantService.js'
import { lookupCanonicalWebsite, resolveKnownTargetFuzzy } from '../src/services/appWebsiteResolver.js'
import { getTtsCooldownRemainingMs, resetVoiceCooldowns, synthesizeVoice } from '../src/services/voiceService.js'

test('normalizeAssistantCommand strips phonetic Whisper wake phrases while keeping greetings', () => {
  assert.equal(normalizeAssistantCommand('HAY MAX, OPEN YOUTUBE'), 'OPEN YOUTUBE')
  assert.equal(normalizeAssistantCommand('HEMAX, open Astar.'), 'open Astar.')
  assert.equal(normalizeAssistantCommand('hey open hotstor'), 'open hotstor')
  assert.equal(normalizeAssistantCommand('Hi Max.'), 'Hi Max.')
  assert.equal(normalizeAssistantCommand('Hey Max'), '')
})

test('fuzzy phonetic launcher resolves spoken JioHotstar/app variants without weakening shell blocks', () => {
  assert.equal(resolveKnownTargetFuzzy('Gio Hostar'), 'jiohotstar')
  assert.equal(resolveKnownTargetFuzzy('Jio or Star'), 'jiohotstar')
  assert.equal(resolveKnownTargetFuzzy('hotstor'), 'hotstar')
  assert.equal(resolveKnownTargetFuzzy('Astar'), 'jiohotstar')
  assert.equal(resolveKnownTargetFuzzy('Whatsap'), 'whatsapp')
  assert.equal(resolveKnownTargetFuzzy('nonexistentapp98765'), null)
  assert.equal(resolveKnownTargetFuzzy('powershell'), null)

  assert.equal(lookupCanonicalWebsite('Jio or Star')?.url, 'https://www.jiohotstar.com/')
  assert.equal(lookupCanonicalWebsite('hotstor')?.url, 'https://www.jiohotstar.com/')

  for (const spoken of [
    'Max, open Jio or Star.',
    'Max, open Gio Hostar.',
    'HEMAX, open Astar.',
    'hey open hotstor',
  ]) {
    const proposal = deterministicProposal(spoken, { agentPermissions: { allowAppWebsiteLaunch: true } })
    assert.equal(proposal.action, 'OPEN_APPLICATION', `Expected OPEN_APPLICATION for "${spoken}"`)
    assert.equal(proposal.application, 'JioHotstar')
    assert.equal(proposal.fallbackUrl, 'https://www.jiohotstar.com/')
  }

  const blocked = deterministicProposal('hey open powershell', {})
  assert.equal(blocked.action, 'NONE')
  assert.match(blocked.reply, /command shells|cannot be opened/i)
})

test('voice TTS cooldown state can be inspected and reset cleanly without breaking API contracts', async () => {
  resetVoiceCooldowns()
  assert.equal(getTtsCooldownRemainingMs('groq'), 0)
  // Missing keys when isolated should return structured 503 rather than crashing
  if (!process.env.GROQ_API_KEY && !process.env.OPENAI_API_KEY) {
    await assert.rejects(() => synthesizeVoice({ text: 'Hello', voice: 'hannah' }), /configured/i)
  }
})
