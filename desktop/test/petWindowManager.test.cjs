const test = require('node:test')
const assert = require('node:assert/strict')
const {
  PET_HEIGHT,
  PET_WIDTH,
  clampPetPosition,
  parsePetPosition,
  petContextMenuTemplate,
  petPosition,
  setPetMouseInteractive,
} = require('../electron/petWindowManager.cjs')

test('desktop pet starts inside the lower-right work area', () => {
  const workArea = { x: 100, y: 50, width: 1600, height: 900 }
  const position = petPosition(workArea)
  assert.equal(position.x, workArea.x + workArea.width - PET_WIDTH - 18)
  assert.equal(position.y, workArea.y + workArea.height - PET_HEIGHT - 18)
  assert.ok(position.x >= workArea.x)
  assert.ok(position.y >= workArea.y)
  assert.ok(PET_WIDTH <= 120)
  assert.ok(PET_HEIGHT <= 150)
})

test('desktop pet movement stays inside the selected display work area', () => {
  const workArea = { x: -1200, y: 40, width: 1200, height: 800 }
  assert.deepEqual(clampPetPosition({ x: -2000, y: -500 }, workArea), { x: -1192, y: 48 })
  assert.deepEqual(
    clampPetPosition({ x: 500, y: 1000 }, workArea),
    { x: -PET_WIDTH - 8, y: workArea.y + workArea.height - PET_HEIGHT - 8 },
  )
})

test('saved pet positions accept only finite coordinates', () => {
  assert.deepEqual(parsePetPosition('{"version":1,"x":120.4,"y":80.7}'), { x: 120, y: 81 })
  assert.equal(parsePetPosition('{"x":"120","y":80}'), null)
  assert.equal(parsePetPosition('not-json'), null)
})

test('pet context menu closes only the pet and keeps MAX available', () => {
  const calls = []
  const template = petContextMenuTemplate({
    openMainWindow: () => calls.push('open'),
    moveToLowerRight: () => calls.push('move'),
    closePet: () => calls.push('close'),
  })

  assert.ok(template.some((item) => item.label === 'Open MAX'))
  const closeItem = template.find((item) => item.label === 'Close pet')
  assert.ok(closeItem)
  assert.equal(template.some((item) => item.label === 'Quit MAX'), false)
  closeItem.click()
  assert.deepEqual(calls, ['close'])
})

test('transparent pet window ignores empty-space clicks but keeps forwarded movement', () => {
  const calls = []
  const window = {
    isDestroyed: () => false,
    setIgnoreMouseEvents: (...args) => calls.push(args),
  }

  assert.equal(setPetMouseInteractive(window, false), true)
  assert.equal(setPetMouseInteractive(window, true), true)
  assert.deepEqual(calls, [
    [true, { forward: true }],
    [false],
  ])
})
