const { app, safeStorage } = require('electron')
const fs = require('node:fs')
const path = require('node:path')

let memoryToken = ''

function credentialPath() {
  return path.join(app.getPath('userData'), 'mymate-credentials.json')
}

function setAccessToken(token) {
  memoryToken = token
  if (!safeStorage.isEncryptionAvailable()) return { persisted: false }
  const encrypted = safeStorage.encryptString(token).toString('base64')
  fs.writeFileSync(credentialPath(), JSON.stringify({ version: 1, token: encrypted }), { encoding: 'utf8', mode: 0o600 })
  return { persisted: true }
}

function getAccessToken() {
  if (memoryToken) return memoryToken
  if (!safeStorage.isEncryptionAvailable()) return ''
  try {
    const record = JSON.parse(fs.readFileSync(credentialPath(), 'utf8'))
    if (record.version !== 1 || typeof record.token !== 'string') return ''
    memoryToken = safeStorage.decryptString(Buffer.from(record.token, 'base64'))
    return memoryToken
  } catch {
    return ''
  }
}

function clearAccessToken() {
  memoryToken = ''
  try { fs.rmSync(credentialPath(), { force: true }) } catch { /* Credential is already absent or locked. */ }
  return { cleared: true }
}

module.exports = { setAccessToken, getAccessToken, clearAccessToken }
