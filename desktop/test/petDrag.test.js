import test from 'node:test'
import assert from 'node:assert/strict'
import {
  movedPastDragThreshold,
  PET_DRAG_THRESHOLD,
  PET_INTERACTIVE_SELECTOR,
  shouldCapturePetMouse,
} from '../src/pet/petDrag.js'

test('pet opens on a click-sized movement and drags after a deliberate move', () => {
  const origin = { x: 100, y: 100 }
  assert.equal(movedPastDragThreshold(origin, { x: 102, y: 103 }), false)
  assert.equal(movedPastDragThreshold(origin, { x: 100 + PET_DRAG_THRESHOLD, y: 100 }), true)
})

test('pet captures the mouse only over controls or during an active drag', () => {
  const petTarget = { closest: (selector) => selector === PET_INTERACTIVE_SELECTOR ? {} : null }
  const emptyTarget = { closest: () => null }

  assert.equal(shouldCapturePetMouse(petTarget), true)
  assert.equal(shouldCapturePetMouse(emptyTarget), false)
  assert.equal(shouldCapturePetMouse(emptyTarget, true), true)
  assert.equal(shouldCapturePetMouse(null), false)
  assert.match(PET_INTERACTIVE_SELECTOR, /\.pet-mic/)
})
