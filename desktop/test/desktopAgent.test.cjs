const test = require('node:test')
const assert = require('node:assert/strict')
const os = require('node:os')
const path = require('node:path')
const fs = require('node:fs')

const {
  assertTrustedPath,
  executeAgentStep,
  getSystemCapabilities,
  matchSafeCommand,
} = require('../electron/desktopAgent.cjs')

test('assertTrustedPath enforces trusted root boundaries and blocks sensitive files', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'mymate-agent-'))
  try {
    assert.throws(() => assertTrustedPath(path.join(root, 'foo.txt'), []), /No trusted folders/)
    const valid = assertTrustedPath(path.join(root, 'docs', 'notes.txt'), [root])
    assert.ok(valid.startsWith(fs.realpathSync(root)))

    assert.throws(() => assertTrustedPath(path.join(root, '..', 'outside.txt'), [root]), /outside your trusted folders/i)
    assert.throws(() => assertTrustedPath(path.join(root, '.env'), [root]), /sensitive file/i)
    assert.throws(() => assertTrustedPath(path.join(root, '.env.local'), [root]), /sensitive file/i)
    assert.throws(() => assertTrustedPath(path.join(root, 'secret.pem'), [root]), /sensitive file/i)
    assert.throws(() => assertTrustedPath(path.join(root, '.ssh', 'id_rsa'), [root]), /protected path segment/i)
    assert.throws(() => assertTrustedPath(path.join(root, 'credentials.json'), [root]), /sensitive file/i)
  } finally {
    fs.rmSync(root, { recursive: true, force: true })
  }
})

test('desktopAgent executes scoped file operations and allowlisted commands safely', async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'mymate-agent-ops-'))
  const trustedFolders = [root]
  try {
    const folderPath = path.join(root, 'workspace')
    const folderRes = await executeAgentStep({ type: 'CREATE_FOLDER', path: folderPath }, { trustedFolders })
    assert.equal(folderRes.executed, true)

    const filePath = path.join(folderPath, 'hello.txt')
    const fileRes = await executeAgentStep({ type: 'CREATE_FILE', path: filePath, content: 'Hello MAX' }, { trustedFolders })
    assert.equal(fileRes.executed, true)

    const listRes = await executeAgentStep({ type: 'LIST_DIRECTORY', path: folderPath }, { trustedFolders })
    assert.ok(listRes.items.some((item) => item.name === 'hello.txt' && item.kind === 'file'))

    const readRes = await executeAgentStep({ type: 'READ_FILE', path: filePath }, { trustedFolders })
    assert.equal(readRes.content, 'Hello MAX')

    const searchRes = await executeAgentStep({ type: 'SEARCH_FILES', path: root, query: 'hello' }, { trustedFolders })
    assert.ok(searchRes.matches.some((item) => item.name === 'hello.txt'))

    const copyPath = path.join(folderPath, 'copy.txt')
    await executeAgentStep({ type: 'COPY_FILE', path: filePath, destinationPath: copyPath }, { trustedFolders })
    assert.equal(fs.existsSync(copyPath), true)

    const renamedPath = path.join(folderPath, 'renamed.txt')
    await executeAgentStep({ type: 'RENAME_FILE', path: copyPath, destinationPath: renamedPath }, { trustedFolders })
    assert.equal(fs.existsSync(renamedPath), true)
    assert.equal(fs.existsSync(copyPath), false)

    const cmdRes = await executeAgentStep({ type: 'RUN_PROJECT_COMMAND', path: folderPath, command: 'node --version' }, { trustedFolders })
    assert.equal(cmdRes.executed, true)
    assert.equal(cmdRes.exitCode, 0)
    assert.match(cmdRes.stdout, /^v\d+/)

    await assert.rejects(
      () => executeAgentStep({ type: 'RUN_PROJECT_COMMAND', path: folderPath, command: 'powershell -Command whoami' }, { trustedFolders }),
      /safe developer allowlist/i,
    )
    assert.throws(() => matchSafeCommand('rm -rf /'), /safe developer allowlist/i)

    const caps = getSystemCapabilities()
    assert.ok(Array.isArray(caps.allowlistedCommands))
    assert.ok(caps.allowlistedCommands.includes('git status'))

    const messyDir = path.join(root, 'downloads')
    fs.mkdirSync(messyDir, { recursive: true })
    fs.writeFileSync(path.join(messyDir, 'photo.png'), 'png', 'utf8')
    fs.writeFileSync(path.join(messyDir, 'notes.pdf'), 'pdf', 'utf8')
    fs.writeFileSync(path.join(messyDir, '.env'), 'SECRET=1', 'utf8')

    const orgRes = await executeAgentStep({ type: 'ORGANIZE_FOLDER', path: messyDir }, { trustedFolders })
    assert.equal(orgRes.executed, true)
    assert.equal(orgRes.movedCount, 2)
    assert.equal(fs.existsSync(path.join(messyDir, 'Images', 'photo.png')), true)
    assert.equal(fs.existsSync(path.join(messyDir, 'Documents', 'notes.pdf')), true)
    assert.equal(fs.existsSync(path.join(messyDir, '.env')), true)

    fs.writeFileSync(path.join(folderPath, 'package.json'), JSON.stringify({ name: 'demo-app', scripts: { test: 'node --test' } }), 'utf8')
    const diagRes = await executeAgentStep({ type: 'DIAGNOSE_ERROR', path: folderPath, command: 'node --version' }, { trustedFolders })
    assert.equal(diagRes.executed, true)
    assert.equal(diagRes.packageName, 'demo-app')
    assert.equal(diagRes.exitCode, 0)
  } finally {
    fs.rmSync(root, { recursive: true, force: true })
  }
})
