import test from 'node:test'
import assert from 'node:assert/strict'
import {
  deterministicProposal,
  validatedProposalPayload,
} from '../src/services/assistantService.js'
import {
  classifyIntent,
  evaluateOrchestrationPermissions,
  permissionCategoryForAction,
} from '../src/services/orchestratorService.js'
import {
  parseUniversalLaunchIntent,
  resolveWebsiteUrlDynamic,
} from '../src/services/appWebsiteResolver.js'

test('universal launcher handles arbitrary Windows apps, hybrid apps, and websites without hardcoded list errors', () => {
  const permsOn = { agentPermissions: { allowAppWebsiteLaunch: true } }

  const jio = deterministicProposal('Hey Max, open JioHotstar.', permsOn)
  assert.equal(jio.action, 'OPEN_APPLICATION')
  assert.equal(jio.application, 'JioHotstar')
  assert.equal(jio.fallbackUrl, 'https://www.jiohotstar.com/')
  assert.match(jio.reply, /Opening JioHotstar/i)

  const spotify = deterministicProposal('Open Spotify', permsOn)
  assert.equal(spotify.action, 'OPEN_APPLICATION')
  assert.equal(spotify.application, 'Spotify')
  assert.equal(spotify.fallbackUrl, 'https://open.spotify.com/')

  const word = deterministicProposal('Open Microsoft Word', permsOn)
  assert.equal(word.action, 'OPEN_APPLICATION')
  assert.equal(word.application, 'Word')

  const chrome = deterministicProposal('Open Chrome', permsOn)
  assert.equal(chrome.action, 'OPEN_APPLICATION')
  assert.equal(chrome.application, 'Google Chrome')

  const vlc = deterministicProposal('Open VLC media player', permsOn)
  assert.equal(vlc.action, 'OPEN_APPLICATION')
  assert.equal(vlc.application, 'VLC media player')

  const google = deterministicProposal('Open Google', permsOn)
  assert.equal(google.action, 'OPEN_APPLICATION')
  assert.equal(google.fallbackUrl, 'https://www.google.com/')

  const github = deterministicProposal('Open GitHub', permsOn)
  assert.equal(github.action, 'OPEN_APPLICATION')
  assert.equal(github.fallbackUrl, 'https://github.com/')

  const domain = deterministicProposal('Open openai.com', permsOn)
  assert.equal(domain.action, 'OPEN_URL')
  assert.equal(domain.url, 'https://openai.com/')

  const unknownApp = deterministicProposal('Open Blender Studio', permsOn)
  assert.equal(unknownApp.action, 'OPEN_APPLICATION')
  assert.equal(unknownApp.application, 'Blender Studio')
  assert.doesNotMatch(unknownApp.reply, /I can currently open Calculator/i)
})

test('natural-language and Tanglish launch, browser search, and in-site search commands resolve cleanly', () => {
  const ytTanglish = deterministicProposal('Max, YouTube open pannu', { agentPermissions: { allowAppWebsiteLaunch: true } })
  assert.equal(ytTanglish.action, 'OPEN_YOUTUBE')
  assert.equal(ytTanglish.query, '')
  assert.match(ytTanglish.reply, /Opening YouTube|open panren/i)

  const whatsappTanglish = deterministicProposal('WhatsApp open pannu', { agentPermissions: { allowAppWebsiteLaunch: true } })
  assert.equal(whatsappTanglish.action, 'OPEN_APPLICATION')
  assert.equal(whatsappTanglish.application, 'WhatsApp')
  assert.equal(whatsappTanglish.fallbackUrl, 'https://web.whatsapp.com/')

  const chromeSearch = deterministicProposal('Open Chrome and search for Java tutorials', { agentPermissions: { allowAppWebsiteLaunch: true } })
  assert.equal(chromeSearch.action, 'OPEN_APPLICATION')
  assert.equal(chromeSearch.application, 'Google Chrome')
  assert.equal(chromeSearch.url, 'https://www.google.com/search?q=Java%20tutorials')

  const browserNews = deterministicProposal("Max, open the browser and search for today's cricket news", { agentPermissions: { allowAppWebsiteLaunch: true } })
  assert.equal(browserNews.action, 'WEB_SEARCH')
  assert.match(browserNews.query, /today's cricket news/i)

  const spotifySearch = parseUniversalLaunchIntent('Open Spotify and search for Anirudh')
  assert.equal(spotifySearch.kind, 'website_search')
  assert.equal(spotifySearch.url, 'https://open.spotify.com/search/Anirudh')

  const vsProj = deterministicProposal('Open my VS Code project', {
    activeProject: { name: 'ResQRoute', folderPath: 'C:\\Projects\\ResQRoute' },
  })
  assert.equal(vsProj.action, 'OPEN_FOLDER')
  assert.equal(vsProj.openInVscode, true)
  assert.equal(vsProj.path, 'C:\\Projects\\ResQRoute')
})

test('standing permission controls confirmation requirements while keeping high-risk actions strictly protected', () => {
  assert.equal(permissionCategoryForAction('OPEN_APPLICATION'), 'app_website_launch')
  assert.equal(permissionCategoryForAction('OPEN_URL'), 'app_website_launch')
  assert.equal(permissionCategoryForAction('WEB_SEARCH'), 'app_website_launch')
  assert.equal(permissionCategoryForAction('READ_FILE'), 'low_risk_read')
  assert.equal(permissionCategoryForAction('PREPARE_BOOKING'), 'high_risk')
  assert.equal(permissionCategoryForAction('SEND_EMAIL'), 'high_risk')
  assert.equal(permissionCategoryForAction('DELETE_FILE'), 'high_risk')

  const enabledCtx = {
    agentPermissions: {
      allowAppWebsiteLaunch: true,
      autoApproveLowRisk: false,
      trustedFolders: ['C:\\Projects'],
    },
  }
  const disabledCtx = {
    agentPermissions: {
      allowAppWebsiteLaunch: false,
      autoApproveLowRisk: true,
      trustedFolders: ['C:\\Projects'],
    },
  }

  const clsOpen = classifyIntent('Open JioHotstar')
  assert.equal(clsOpen.primaryIntent, 'computer_operation')
  assert.equal(evaluateOrchestrationPermissions(clsOpen, enabledCtx, { action: 'OPEN_APPLICATION' }).approvalRequired, false)
  assert.equal(evaluateOrchestrationPermissions(clsOpen, disabledCtx, { action: 'OPEN_APPLICATION' }).approvalRequired, true)

  // Disabled prompt text asks to confirm
  const disabledProposal = deterministicProposal('Open JioHotstar', disabledCtx)
  assert.match(disabledProposal.reply, /Confirm to open/i)

  // High-risk actions ALWAYS require explicit approval even when standing launch permissions are true
  for (const highRiskAction of ['PREPARE_BOOKING', 'SEND_EMAIL', 'COMPOSE_EMAIL', 'COMPOSE_WHATSAPP', 'DELETE_FILE', 'RUN_PROJECT_COMMAND']) {
    const evalRes = evaluateOrchestrationPermissions(clsOpen, {
      agentPermissions: { allowAppWebsiteLaunch: true, autoApproveLowRisk: true, trustedFolders: ['C:\\Projects'] },
    }, { action: highRiskAction })
    assert.equal(evalRes.approvalRequired, true, `${highRiskAction} must always require approval`)
  }
})

test('dynamic website resolver resolves unknown sites safely and rejects blocked shells in schema validation', async () => {
  const mockFetch = async () => ({
    ok: true,
    json: async () => ({
      Results: [{ FirstURL: 'https://www.geeksforgeeks.org/' }],
    }),
  })
  const resolved = await resolveWebsiteUrlDynamic('GeeksforGeeks', { fetchImpl: mockFetch })
  assert.equal(resolved?.url, 'https://www.geeksforgeeks.org/')

  // Valid universal app payload passes validatedProposalPayload
  assert.deepEqual(
    validatedProposalPayload({
      action: 'OPEN_APPLICATION',
      application: 'Spotify',
      fallbackUrl: 'https://open.spotify.com/',
      displayName: 'Spotify Music',
    }),
    {
      application: 'Spotify',
      fallbackUrl: 'https://open.spotify.com/',
      displayName: 'Spotify Music',
    },
  )

  // Blocked shell binaries fail validation even if forced
  assert.throws(
    () => validatedProposalPayload({ action: 'OPEN_APPLICATION', application: 'cmd.exe' }),
    /incomplete or invalid/i,
  )
})
