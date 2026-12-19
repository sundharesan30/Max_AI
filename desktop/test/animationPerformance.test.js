import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import test from 'node:test'
import assert from 'node:assert/strict'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const read = (relativePath) => fs.readFileSync(path.join(root, relativePath), 'utf8')

test('full-screen visual effects use bounded rendering costs', () => {
  const grid = read('src/components/effects/ShapeGrid.jsx')
  const strands = read('src/components/effects/Strands.jsx')
  assert.match(grid, /1000 \/ 24/)
  assert.match(grid, /document\.hidden/)
  assert.match(strands, /dpr: 1/)
  assert.match(strands, /antialias: false/)
  assert.match(strands, /1000 \/ 30/)
})
