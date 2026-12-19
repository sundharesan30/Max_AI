import 'dotenv/config'
import { basename, extname, resolve } from 'node:path'
import { readFile, stat } from 'node:fs/promises'

const MAX_AUDIO_BYTES = 10 * 1024 * 1024
const audioTypes = Object.freeze({
  '.aac': 'audio/aac',
  '.flac': 'audio/flac',
  '.m4a': 'audio/mp4',
  '.mp3': 'audio/mpeg',
  '.mp4': 'audio/mp4',
  '.ogg': 'audio/ogg',
  '.wav': 'audio/wav',
  '.webm': 'audio/webm',
})

function option(name) {
  const index = process.argv.indexOf(`--${name}`)
  return index >= 0 ? process.argv[index + 1] : ''
}

function fail(message) {
  console.error(message)
  process.exitCode = 1
}

async function audioPart(filePath) {
  const absolutePath = resolve(filePath)
  const file = await stat(absolutePath)
  const mimeType = audioTypes[extname(absolutePath).toLowerCase()]
  if (!mimeType) throw new Error(`Unsupported audio file: ${basename(absolutePath)}`)
  if (!file.size || file.size > MAX_AUDIO_BYTES) {
    throw new Error(`${basename(absolutePath)} must be between 1 byte and 10 MiB`)
  }
  return {
    filename: basename(absolutePath),
    blob: new Blob([await readFile(absolutePath)], { type: mimeType }),
  }
}

async function postForm(path, form) {
  const response = await fetch(`https://api.openai.com/v1${path}`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${process.env.OPENAI_API_KEY}` },
    body: form,
  })
  const payload = await response.json().catch(() => ({}))
  if (!response.ok) {
    throw new Error(payload?.error?.message || `OpenAI voice setup failed with status ${response.status}`)
  }
  return payload
}

async function main() {
  const consentPath = option('consent')
  const samplePath = option('sample')
  const language = option('language') || 'en'
  const name = option('name') || 'MyMate Tamil Female'
  const confirmed = process.argv.includes('--confirm-consent')

  if (!process.env.OPENAI_API_KEY) {
    return fail('OPENAI_API_KEY must be configured in server/.env before creating a custom voice.')
  }
  if (!confirmed || !consentPath || !samplePath) {
    return fail(
      'Usage: npm --workspace server run voice:create -- --consent <consent.ogg> --sample <sample.ogg> '
      + '--language en --name "MyMate Tamil Female" --confirm-consent\n'
      + 'Run this only when the same voice owner recorded an exact OpenAI consent phrase and authorized this use.',
    )
  }

  const [consentAudio, sampleAudio] = await Promise.all([
    audioPart(consentPath),
    audioPart(samplePath),
  ])
  const consentForm = new FormData()
  consentForm.set('name', `${name} consent`)
  consentForm.set('language', language)
  consentForm.set('recording', consentAudio.blob, consentAudio.filename)
  const consent = await postForm('/audio/voice_consents', consentForm)

  const voiceForm = new FormData()
  voiceForm.set('name', name)
  voiceForm.set('consent', consent.id)
  voiceForm.set('audio_sample', sampleAudio.blob, sampleAudio.filename)
  const voice = await postForm('/audio/voices', voiceForm)

  console.log('Custom voice created. Add this server-only value to server/.env, then restart MyMate:')
  console.log(`OPENAI_CUSTOM_VOICE_ID=${voice.id}`)
}

main().catch((error) => fail(error?.message || 'Custom voice creation failed.'))
