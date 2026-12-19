import test from 'node:test'
import assert from 'node:assert/strict'
import { animationFrameAt, atlasPosition, PET_ANIMATION_ROWS } from '../src/pet/petSpriteAnimation.js'

test('v2 sprite animation rows match the Codex standard states', () => {
  assert.equal(Object.keys(PET_ANIMATION_ROWS).length, 9)
  assert.deepEqual(PET_ANIMATION_ROWS.idle.durations, [280, 110, 110, 140, 140, 320])
  assert.equal(PET_ANIMATION_ROWS['running-right'].row, 1)
  assert.equal(PET_ANIMATION_ROWS['running-left'].row, 2)
  assert.equal(PET_ANIMATION_ROWS.review.row, 8)
})

test('animation frames follow durations and loop without drifting rows', () => {
  assert.deepEqual(animationFrameAt('idle', 0), { state: 'idle', row: 0, column: 0, cycleDuration: 1100 })
  assert.equal(animationFrameAt('idle', 279).column, 0)
  assert.equal(animationFrameAt('idle', 280).column, 1)
  assert.equal(animationFrameAt('idle', 1100).column, 0)
  assert.equal(animationFrameAt('jumping', 560).column, 4)
  assert.equal(animationFrameAt('missing-state', 0).state, 'idle')
})

test('atlas positions map v2 cells to the 8 by 11 CSS background grid', () => {
  assert.deepEqual(atlasPosition({ row: 0, column: 0 }), { x: '0%', y: '0%' })
  assert.deepEqual(atlasPosition({ row: 10, column: 7 }), { x: '100%', y: '100%' })
  assert.equal(atlasPosition({ row: 5, column: 0 }).y, '50%')
})
