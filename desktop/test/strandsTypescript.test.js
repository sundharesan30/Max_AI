import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import test from 'node:test'
import assert from 'node:assert/strict'

const desktopRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const read = (relativePath) => fs.readFileSync(path.join(desktopRoot, relativePath), 'utf8')

test('Strands.tsx exports fully-typed TypeScript component with zero any types', () => {
  const tsxSource = read('src/components/ui/Strands.tsx')
  assert.match(tsxSource, /export interface StrandsProps/)
  assert.match(tsxSource, /export default function Strands/)
  assert.match(tsxSource, /useRef<HTMLDivElement>/)
  assert.match(tsxSource, /WEBGL_lose_context/)
  assert.match(tsxSource, /cancelAnimationFrame/)
  assert.match(tsxSource, /import '\.\/Strands\.css'/)
  assert.doesNotMatch(tsxSource, /:\s*any\b/)
})

test('Strands.css defines responsive full-width and full-height canvas container', () => {
  const cssSource = read('src/components/ui/Strands.css')
  assert.match(cssSource, /\.strands-container/)
  assert.match(cssSource, /width:\s*100%/)
  assert.match(cssSource, /height:\s*100%/)
})
