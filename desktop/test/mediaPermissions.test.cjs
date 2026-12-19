const test = require('node:test')
const assert = require('node:assert/strict')
const {
  cameraSettingsUrl,
  isAudioOnlyRequest,
  isTrustedAppUrl,
  isTrustedMediaRequest,
  microphoneSettingsUrl,
} = require('../electron/mediaPermissions.cjs')

test('microphone permission is limited to the trusted main application', () => {
  assert.equal(isTrustedAppUrl('http://127.0.0.1:5180/assistant', false), true)
  assert.equal(isTrustedAppUrl('http://localhost:5180/assistant', false), false)
  assert.equal(isTrustedAppUrl('mymate://app/index.html', true), true)
  assert.equal(isTrustedAppUrl('https://example.com', true), false)
})

test('trusted MyMate media requests allow microphone and camera only', () => {
  assert.equal(isAudioOnlyRequest('media', {
    mediaTypes: ['audio'],
    securityOrigin: 'mymate://app',
  }, true), true)
  assert.equal(isAudioOnlyRequest('media', {
    mediaTypes: ['audio', 'video'],
    securityOrigin: 'mymate://app',
  }, true), false)
  assert.equal(isTrustedMediaRequest('media', {
    mediaTypes: ['video'],
    securityOrigin: 'mymate://app',
  }, true), true)
  assert.equal(isTrustedMediaRequest('media', {
    mediaTypes: ['audio', 'video'],
    securityOrigin: 'mymate://app',
  }, true), true)
  assert.equal(isTrustedMediaRequest('media', {
    mediaTypes: ['video'],
    securityOrigin: 'https://example.com',
  }, true), false)
  assert.equal(isAudioOnlyRequest('notifications', {
    mediaTypes: ['audio'],
    securityOrigin: 'mymate://app',
  }, true), false)
})

test('microphone recovery opens only the fixed Windows privacy page', () => {
  assert.equal(microphoneSettingsUrl('win32'), 'ms-settings:privacy-microphone')
  assert.equal(microphoneSettingsUrl('darwin'), null)
  assert.equal(microphoneSettingsUrl('linux'), null)
})

test('camera recovery opens only the fixed Windows privacy page', () => {
  assert.equal(cameraSettingsUrl('win32'), 'ms-settings:privacy-webcam')
  assert.equal(cameraSettingsUrl('darwin'), null)
  assert.equal(cameraSettingsUrl('linux'), null)
})
