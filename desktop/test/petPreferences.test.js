import test from 'node:test'
import assert from 'node:assert/strict'
import { PET_CHOICES, normalizePetChoice } from '../src/utils/petPreferences.js'
import { normalizeSettings } from '../src/utils/validation.js'

test('pet preferences expose only Kavi, Nila, and Miko with Kavi as the fallback', () => {
  assert.deepEqual(PET_CHOICES.map((pet) => pet.id), [
    'kavi-adventurer',
    'nila-guide',
    'miko-collie',
  ])
  assert.equal(normalizePetChoice('miko-collie'), 'miko-collie')
  assert.equal(normalizePetChoice('codex'), 'kavi-adventurer')
  assert.equal(normalizePetChoice('not-a-pet'), 'kavi-adventurer')
})

test('voice and pet settings retain safe choices with useful defaults', () => {
  const selected = normalizeSettings({
    userName: 'Sundhar',
    assistantVoice: 'troy',
    petCharacter: 'nila-guide',
    autoSendVoiceRequests: false,
    autoRunSafeActions: false,
    microphoneDeviceId: 'built-in-array-mic',
    petVisible: false,
  })
  assert.equal(selected.assistantVoice, 'troy')
  assert.equal(selected.petCharacter, 'nila-guide')
  assert.equal(selected.autoSendVoiceRequests, true)
  assert.equal(selected.autoRunSafeActions, false)
  assert.equal(selected.microphoneDeviceId, 'built-in-array-mic')
  assert.equal(selected.petVisible, false)

  const defaults = normalizeSettings({ userName: 'Sundhar', assistantVoice: 'unknown', petCharacter: 'unknown' })
  assert.equal(defaults.assistantVoice, 'hannah')
  assert.equal(defaults.petCharacter, 'kavi-adventurer')
  assert.equal(defaults.autoSendVoiceRequests, true)
  assert.equal(defaults.autoRunSafeActions, true)
  assert.equal(defaults.microphoneDeviceId, '')
  assert.equal(defaults.collegeMailProvider, 'gmail')
  assert.equal(defaults.collegeMailAccount, '')
  assert.equal(defaults.petVisible, false)
})

test('college mail settings allow only supported providers and valid email addresses', () => {
  const settings = normalizeSettings({
    collegeMailProvider: 'outlook',
    collegeMailAccount: 'Student@College.edu',
  })
  assert.equal(settings.collegeMailProvider, 'outlook')
  assert.equal(settings.collegeMailAccount, 'student@college.edu')

  const invalid = normalizeSettings({
    collegeMailProvider: 'custom',
    collegeMailAccount: 'not-an-email',
  })
  assert.equal(invalid.collegeMailProvider, 'gmail')
  assert.equal(invalid.collegeMailAccount, '')
})
