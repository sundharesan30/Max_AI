import test from 'node:test'
import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import { readFile } from 'node:fs/promises'
import {
  IMAGE_STUDIO_STYLES,
  estimateBase64DataUrlBytes,
  validateImageStudioFile,
} from '../src/utils/imageStudioHelpers.js'
import { pdfPageNeedsOcr } from '../src/utils/pdfDocumentExtractor.js'

test('desktop package.json removes unused 3D, Radix, and CVA packages and drops dead assets', async () => {
  const pkg = JSON.parse(await readFile(new URL('../package.json', import.meta.url), 'utf8'))
  for (const removed of [
    'three',
    '@react-three/drei',
    '@react-three/fiber',
    '@react-three/rapier',
    'meshline',
    '@radix-ui/react-separator',
    '@radix-ui/react-slot',
    'class-variance-authority',
  ]) {
    assert.equal(Object.hasOwn(pkg.dependencies || {}, removed), false, `${removed} should be removed`)
  }

  for (const deadFile of [
    '../src/assets/lanyard/card.glb',
    '../src/components/common/CapsuleButton.jsx',
    '../src/components/common/SkeletonCard.jsx',
    '../src/components/spoken/LiveVoiceSubtitle.jsx',
    '../src/hooks/useStudyCamera.js',
  ]) {
    assert.equal(existsSync(new URL(deadFile, import.meta.url)), false, `${deadFile} should be deleted`)
  }
})

test('ImageStudio helpers, components, PDF extractor module, and App lazy splitting are cleanly factored', async () => {
  assert.ok(IMAGE_STUDIO_STYLES.length >= 7)
  assert.match(validateImageStudioFile({ type: 'image/gif', size: 100 }), /PNG, JPG, or WebP/)
  assert.match(validateImageStudioFile({ type: 'image/png', size: 9 * 1024 * 1024 }), /smaller than 8 MB/)
  assert.equal(validateImageStudioFile({ type: 'image/png', size: 1024 }), '')
  assert.ok(estimateBase64DataUrlBytes('data:image/png;base64,AAAAAAAA') > 0)

  assert.equal(pdfPageNeedsOcr('   1 / 12   '), true)
  assert.equal(pdfPageNeedsOcr('This document defines the distributed transaction recovery guarantees for PostgreSQL.'), false)

  const appSrc = await readFile(new URL('../src/App.jsx', import.meta.url), 'utf8')
  assert.match(appSrc, /lazy\(\(\) => import\('\.\/pages\/ImageStudioPage\.jsx'\)\)/)
  assert.match(appSrc, /lazy\(\(\) => import\('\.\/pages\/SettingsPage\.jsx'\)\)/)
  assert.match(appSrc, /<Suspense\b/)

  assert.equal(existsSync(new URL('../src/components/images/ImageStudioControls.jsx', import.meta.url)), true)
  assert.equal(existsSync(new URL('../src/components/images/ImageStudioPreview.jsx', import.meta.url)), true)
})
