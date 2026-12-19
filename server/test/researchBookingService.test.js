import test from 'node:test'
import assert from 'node:assert/strict'
import { configureTestEnvironment } from '../test-support/setup.js'

configureTestEnvironment()

const {
  buildBookingOptions,
  handleResearchOrBookingTurn,
  parseBookingIntent,
  performWebResearch,
  resolveRelativeBookingDate,
} = await import('../src/services/researchBookingService.js')
const { validatedProposalPayload } = await import('../src/services/assistantService.js')
const { classifyActionRisk } = await import('../src/services/agentAuditService.js')

test('resolveRelativeBookingDate resolves tomorrow and weekday accurately in Asia/Kolkata', () => {
  const fixedNow = new Date('2026-12-15T06:00:00Z')
  assert.equal(resolveRelativeBookingDate('flights tomorrow', 'Asia/Kolkata', fixedNow), '2026-12-16')
  assert.equal(resolveRelativeBookingDate('hotel today', 'Asia/Kolkata', fixedNow), '2026-12-15')
  assert.equal(resolveRelativeBookingDate('train next Friday', 'Asia/Kolkata', fixedNow), '2026-12-25')
})

test('parseBookingIntent and handleResearchOrBookingTurn ask cleanly when required origin or location is missing', async () => {
  const trainTurn = await handleResearchOrBookingTurn({
    message: 'Find a train ticket to Bengaluru.',
    timeZone: 'Asia/Kolkata',
    env: { NODE_ENV: 'test' },
  })
  assert.equal(trainTurn.handled, true)
  assert.equal(trainTurn.needsInput, true)
  assert.ok(trainTurn.missingDetails.includes('departure city'))
  assert.equal(trainTurn.bookingAction, null)

  const hotelTurnNoLoc = await handleResearchOrBookingTurn({
    message: 'Search hotels near this location.',
    timeZone: 'Asia/Kolkata',
    location: null,
    env: { NODE_ENV: 'test' },
  })
  assert.equal(hotelTurnNoLoc.handled, true)
  assert.equal(hotelTurnNoLoc.needsInput, true)
  assert.match(hotelTurnNoLoc.reply, /city or area/i)
})

test('booking assistant supports flights, buses, shopping, and manual city override without fabricating prices', async () => {
  const fixedNow = new Date('2026-12-15T06:00:00Z')
  const flights = await handleResearchOrBookingTurn({
    message: 'Find flights from Chennai to Delhi tomorrow.',
    timeZone: 'Asia/Kolkata',
    now: fixedNow,
    env: { NODE_ENV: 'test' },
  })
  assert.equal(flights.handled, true)
  assert.equal(flights.needsInput, false)
  assert.match(flights.reply, /Chennai → Delhi/)
  assert.match(flights.reply, /2026-12-16/)
  assert.match(flights.reply, /Google Flights/)
  assert.match(flights.reply, /does not invent prices/i)
  assert.equal(flights.bookingAction.action, 'PREPARE_BOOKING')
  assert.equal(classifyActionRisk('PREPARE_BOOKING'), 'HIGH')

  const valid = validatedProposalPayload({
    action: 'PREPARE_BOOKING',
    url: flights.bookingAction.url,
    providerName: flights.bookingAction.providerName,
    summary: flights.bookingAction.summary,
  })
  assert.equal(valid.providerName, 'Google Flights')

  const nearHotels = parseBookingIntent('Search hotels near this location.', 'Asia/Kolkata', { city: 'Coimbatore', source: 'manual' }, fixedNow)
  assert.equal(nearHotels.missingDetails.length, 0)
  assert.equal(nearHotels.city, 'Coimbatore')
  assert.equal(nearHotels.usedSavedCity, true)

  const busOpts = buildBookingOptions(parseBookingIntent('Compare bus services from Chennai to Madurai tomorrow', 'Asia/Kolkata', null, fixedNow))
  assert.ok(busOpts.some((o) => o.provider === 'redBus'))

  const laptopTurn = await handleResearchOrBookingTurn({
    message: 'Find the cheapest available laptop.',
    timeZone: 'Asia/Kolkata',
    env: { NODE_ENV: 'test' },
  })
  assert.equal(laptopTurn.handled, true)
  assert.match(laptopTurn.reply, /Amazon India/)
  assert.match(laptopTurn.reply, /Flipkart/)
})

test('performWebResearch queries configured Brave/DuckDuckGo HTTPS endpoints cleanly without inventing results on error', async () => {
  const mockFetch = async (url) => ({
    ok: true,
    json: async () => ({
      web: {
        results: [
          { title: 'IndiGo Chennai Delhi', url: 'https://www.goindigo.in/', description: 'Daily nonstop flights.' },
        ],
      },
    }),
  })
  const okRes = await performWebResearch('Chennai to Delhi flights', {
    env: { BRAVE_SEARCH_API_KEY: 'test-key' },
    fetchImpl: mockFetch,
  })
  assert.equal(okRes.provider, 'brave')
  assert.equal(okRes.liveDataAvailable, true)
  assert.equal(okRes.results[0].url, 'https://www.goindigo.in/')

  const failRes = await performWebResearch('Chennai to Delhi flights', {
    env: {},
    fetchImpl: async () => { throw new Error('Offline') },
  })
  assert.equal(failRes.provider, 'offline_links')
  assert.equal(failRes.liveDataAvailable, false)
  assert.equal(failRes.results.length, 0)
})
