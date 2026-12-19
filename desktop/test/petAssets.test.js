import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile, stat } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'

const petRoot = fileURLToPath(new URL('../public/pets/', import.meta.url))
const expectedPets = [
  ['miko-collie', 'Miko'],
  ['nila-guide', 'Nila'],
  ['kavi-adventurer', 'Kavi'],
]

test('custom pets ship complete v2 manifests and sprite atlases', async () => {
  for (const [id, displayName] of expectedPets) {
    const directory = new URL(`${id}/`, new URL('../public/pets/', import.meta.url))
    const manifest = JSON.parse(await readFile(new URL('pet.json', directory), 'utf8'))
    const sprite = await stat(new URL('spritesheet.webp', directory))

    assert.equal(manifest.id, id)
    assert.equal(manifest.displayName, displayName)
    assert.equal(manifest.spriteVersionNumber, 2)
    assert.equal(manifest.spritesheetPath, 'spritesheet.webp')
    assert.ok(sprite.isFile())
    assert.ok(sprite.size > 100_000, `${id} spritesheet should not be empty`)
  }
})

test('pet asset root is resolved inside the renderer public directory', () => {
  assert.match(petRoot, /desktop[\\/]public[\\/]pets[\\/]$/)
})
