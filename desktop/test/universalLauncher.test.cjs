const test = require('node:test')
const assert = require('node:assert/strict')
const { EventEmitter } = require('node:events')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const {
  isBlockedShellTarget,
  launchApplicationOrWebsite,
  resolveInstalledApplication,
} = require('../electron/universalLauncher.cjs')
const {
  executeDesktopAction,
  validatedDesktopAction,
} = require('../electron/desktopActions.cjs')

test('universal launcher blocks command shells and administrative binaries', () => {
  for (const blocked of ['powershell', 'PowerShell.exe', 'cmd', 'pwsh', 'bash', 'mshta', 'regedit', 'diskpart', 'wscript']) {
    assert.equal(isBlockedShellTarget(blocked), true)
    assert.equal(validatedDesktopAction({ type: 'OPEN_APPLICATION', application: blocked }), null)
  }
})

test('universal launcher accepts arbitrary safe app names and HTTPS fallback URLs', () => {
  const valid = validatedDesktopAction({
    type: 'OPEN_APPLICATION',
    application: 'JioHotstar',
    fallbackUrl: 'https://www.jiohotstar.com/',
    displayName: 'JioHotstar',
  })
  assert.deepEqual(valid, {
    type: 'OPEN_APPLICATION',
    application: 'JioHotstar',
    fallbackUrl: 'https://www.jiohotstar.com/',
    displayName: 'JioHotstar',
  })

  // Rejects non-HTTPS fallback URL
  assert.equal(validatedDesktopAction({
    type: 'OPEN_APPLICATION',
    application: 'JioHotstar',
    fallbackUrl: 'http://insecure.example.com/',
  }), null)
})

test('resolveInstalledApplication matches Start Menu, Store AUMID, and App Paths apps accurately', () => {
  const apps = [
    { name: 'Spotify', normalizedName: 'spotify', source: 'windows_start_apps', appId: 'SpotifyAB.SpotifyMusic!Spotify' },
    { name: 'WhatsApp', normalizedName: 'whatsapp', source: 'windows_start_apps', appId: '5319275A.WhatsAppDesktop!App' },
    { name: 'Google Chrome', normalizedName: 'google chrome', source: 'registry_app_paths', executablePath: 'C:\\Chrome\\chrome.exe' },
    { name: 'Word', normalizedName: 'word', source: 'windows_start_apps', appId: 'Microsoft.Office.WINWORD.EXE.15' },
    { name: 'WordPad', normalizedName: 'wordpad', source: 'start_menu', shortcutPath: 'C:\\wordpad.lnk' },
    { name: 'VLC media player', normalizedName: 'vlc media player', source: 'start_menu', appId: 'VLC' },
    { name: 'Visual Studio Code', normalizedName: 'visual studio code', source: 'windows_start_apps', appId: 'Microsoft.VisualStudioCode' },
  ]

  assert.equal(resolveInstalledApplication('Spotify', apps)?.name, 'Spotify')
  assert.equal(resolveInstalledApplication('WhatsApp', apps)?.name, 'WhatsApp')
  assert.equal(resolveInstalledApplication('Chrome', apps)?.name, 'Google Chrome')
  assert.equal(resolveInstalledApplication('Microsoft Word', apps)?.name, 'Word')
  assert.equal(resolveInstalledApplication('VLC', apps)?.name, 'VLC media player')
  assert.equal(resolveInstalledApplication('VS Code', apps)?.name, 'Visual Studio Code')
  assert.equal(resolveInstalledApplication('NonExistentFakeApp9876', apps), null)
})

test('launchApplicationOrWebsite launches installed AUMID app, specific browser with URL, website fallback, and fails honestly on missing targets', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'max-universal-launch-'))
  const fakeChrome = path.join(tmpDir, 'chrome.exe')
  fs.writeFileSync(fakeChrome, 'binary-placeholder', 'utf8')

  const discoveredApps = [
    { name: 'Spotify', normalizedName: 'spotify', source: 'windows_start_apps', appId: 'SpotifyAB.SpotifyMusic!Spotify' },
    { name: 'Google Chrome', normalizedName: 'google chrome', source: 'registry_app_paths', executablePath: fakeChrome },
  ]

  const spawned = []
  const fakeSpawn = (bin, args, opts) => {
    const child = new EventEmitter()
    child.pid = 4321
    child.unref = () => {}
    spawned.push({ bin, args, shell: opts.shell })
    process.nextTick(() => child.emit('spawn'))
    return child
  }
  const externalUrls = []
  const shellApi = {
    openPath: async () => '',
    openExternal: async (url) => externalUrls.push(url),
  }

  try {
    // 1. Installed Store/AUMID app launches via explorer shell:AppsFolder without shell=true
    const spotifyRes = await launchApplicationOrWebsite(
      { application: 'Spotify', fallbackUrl: 'https://open.spotify.com/' },
      shellApi,
      { discoveredApps, spawnProcess: fakeSpawn },
    )
    assert.equal(spotifyRes.executed, true)
    assert.equal(spotifyRes.verified, true)
    assert.equal(spotifyRes.launchedAs, 'application')
    assert.equal(spawned[0].bin, 'explorer.exe')
    assert.equal(spawned[0].shell, false)
    assert.deepEqual(spawned[0].args, ['shell:AppsFolder\\SpotifyAB.SpotifyMusic!Spotify'])

    // 2. Installed Chrome + Search URL launches Chrome executable directly
    const chromeSearchRes = await launchApplicationOrWebsite(
      { application: 'Google Chrome', url: 'https://www.google.com/search?q=Java+tutorials' },
      shellApi,
      { discoveredApps, spawnProcess: fakeSpawn },
    )
    assert.equal(chromeSearchRes.executed, true)
    assert.equal(chromeSearchRes.launchedAs, 'application_with_url')
    assert.equal(spawned[1].bin, fakeChrome)
    assert.deepEqual(spawned[1].args, ['https://www.google.com/search?q=Java+tutorials'])

    // 3. Uninstalled hybrid app (JioHotstar) falls back cleanly to verified official website
    const jioRes = await executeDesktopAction(
      { type: 'OPEN_APPLICATION', application: 'JioHotstar', fallbackUrl: 'https://www.jiohotstar.com/', displayName: 'JioHotstar' },
      shellApi,
      'C:\\Windows',
      { discoveredApps, spawnProcess: fakeSpawn },
    )
    assert.equal(jioRes.executed, true)
    assert.equal(jioRes.launchedAs, 'website')
    assert.deepEqual(externalUrls, ['https://www.jiohotstar.com/'])

    // 4. Unknown missing app without website never claims success
    await assert.rejects(
      () => launchApplicationOrWebsite({ application: 'ZzzUnknownNonExistentApp' }, shellApi, { discoveredApps, spawnProcess: fakeSpawn }),
      /Could not find/i,
    )
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true })
  }
})
