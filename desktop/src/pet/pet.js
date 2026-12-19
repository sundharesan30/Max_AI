import './pet.css'
import { movedPastDragThreshold, shouldCapturePetMouse } from './petDrag.js'
import { animationFrameAt, atlasPosition, PET_ANIMATION_ROWS } from './petSpriteAnimation.js'
import { normalizePetChoice } from '../utils/petPreferences.js'
import { normalizeThemePreset } from '../utils/themePreferences.js'

const pet = document.getElementById('pet-button')
const closeButton = document.getElementById('pet-close')
const micButton = document.getElementById('pet-mic')
const stage = document.querySelector('.pet-stage')
const sprite = document.getElementById('pet-sprite')
let pointerOrigin = null
let dragging = false
let moveFrame = null
let suppressClickUntil = 0
let lastPointerX = null
let lastPointerPoint = null
let spriteAnimationFrame = null
let spriteState = 'idle'
let spriteStateStartedAt = 0
let spriteReturnTimer = null
let mouseInteractive = null
let micRequestPending = false

function setMouseInteractive(interactive) {
  if (mouseInteractive === interactive) return
  mouseInteractive = interactive
  window.mymatePet?.setMouseInteractive?.(interactive)
}

window.addEventListener('mousemove', (event) => {
  setMouseInteractive(shouldCapturePetMouse(event.target, pointerOrigin !== null))
})
window.addEventListener('mouseleave', () => {
  if (pointerOrigin === null) setMouseInteractive(false)
})
setMouseInteractive(false)

function renderSpriteFrame(timestamp) {
  if (document.documentElement.dataset.petKind !== 'sprite') {
    spriteAnimationFrame = null
    return
  }
  const reduceMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
  const frame = animationFrameAt(spriteState, reduceMotion ? 0 : timestamp - spriteStateStartedAt)
  const position = atlasPosition(frame)
  sprite.style.setProperty('--pet-frame-x', position.x)
  sprite.style.setProperty('--pet-frame-y', position.y)
  spriteAnimationFrame = window.requestAnimationFrame(renderSpriteFrame)
}

function setSpriteAnimation(state, holdMs = 0) {
  if (document.documentElement.dataset.petKind !== 'sprite' || !PET_ANIMATION_ROWS[state]) return
  if (spriteState !== state) {
    spriteState = state
    spriteStateStartedAt = window.performance.now()
  }
  window.clearTimeout(spriteReturnTimer)
  spriteReturnTimer = holdMs > 0
    ? window.setTimeout(() => setSpriteAnimation('idle'), holdMs)
    : null
  if (spriteAnimationFrame === null) {
    spriteAnimationFrame = window.requestAnimationFrame(renderSpriteFrame)
  }
}

function readPetSettings() {
  try {
    return JSON.parse(localStorage.getItem('mymate_settings') || '{}')
  } catch {
    return {}
  }
}

const PET_NAMES = {
  'miko-collie': 'Miko',
  'nila-guide': 'Nila',
  'kavi-adventurer': 'Kavi',
}

function updatePetDOM(choice) {
  const character = normalizePetChoice(choice)
  document.documentElement.dataset.pet = character
  document.documentElement.dataset.petKind = 'sprite'
  sprite.style.backgroundImage = `url("/pets/${character}/spritesheet.webp")`
  spriteState = 'idle'
  spriteStateStartedAt = window.performance.now()
  setSpriteAnimation('idle')
  const labelEl = document.querySelector('.pet-label')
  if (labelEl) labelEl.textContent = PET_NAMES[character] || 'Kavi'
}

function applyPetSettings() {
  const settings = readPetSettings()
  updatePetDOM(settings.petCharacter)
  document.documentElement.dataset.themePreset = normalizeThemePreset(settings.themePreset)
  return settings.petVisible !== false
}

window.mymatePet?.ready?.(applyPetSettings())
window.addEventListener('storage', (event) => {
  if (event.key === 'mymate_settings') window.mymatePet?.ready?.(applyPetSettings())
})
window.mymatePet?.onCharacterChanged?.((character) => {
  updatePetDOM(character)
})

async function hidePet() {
  const settings = { ...readPetSettings(), petVisible: false }
  localStorage.setItem('mymate_settings', JSON.stringify(settings))
  await window.mymatePet?.hide?.()
}

closeButton.addEventListener('pointerdown', (event) => event.stopPropagation())
closeButton.addEventListener('click', async (event) => {
  event.stopPropagation()
  await hidePet()
})
window.mymatePet?.onCloseRequested?.(() => { void hidePet() })

function requestPetMove() {
  if (moveFrame !== null) return
  moveFrame = window.requestAnimationFrame(() => {
    moveFrame = null
    if (lastPointerPoint) window.mymatePet?.moveDrag?.(lastPointerPoint)
  })
}

function finishPetDrag(event) {
  if (!pointerOrigin) return
  if (moveFrame !== null) {
    window.cancelAnimationFrame(moveFrame)
    moveFrame = null
    if (dragging && lastPointerPoint) window.mymatePet?.moveDrag?.(lastPointerPoint)
  }
  window.mymatePet?.endDrag?.()
  if (dragging) suppressClickUntil = window.performance.now() + 300
  pointerOrigin = null
  lastPointerX = null
  lastPointerPoint = null
  dragging = false
  if (Number.isInteger(event?.pointerId) && stage.hasPointerCapture?.(event.pointerId)) {
    stage.releasePointerCapture(event.pointerId)
  }
  stage.classList.remove('dragging')
  setSpriteAnimation('idle')
  const targetUnderPointer = Number.isFinite(event?.clientX) && Number.isFinite(event?.clientY)
    ? document.elementFromPoint(event.clientX, event.clientY)
    : event?.target
  setMouseInteractive(shouldCapturePetMouse(targetUnderPointer))
}

stage.addEventListener('pointerdown', (event) => {
  if (!event.isPrimary || event.button !== 0) return
  pointerOrigin = { x: event.screenX, y: event.screenY }
  lastPointerX = event.screenX
  lastPointerPoint = { x: event.screenX, y: event.screenY }
  dragging = false
  setMouseInteractive(true)
  stage.setPointerCapture?.(event.pointerId)
  window.mymatePet?.startDrag?.(pointerOrigin)
})

stage.addEventListener('pointermove', (event) => {
  if (!pointerOrigin || !event.isPrimary) return
  if (!dragging && movedPastDragThreshold(pointerOrigin, { x: event.screenX, y: event.screenY })) {
    dragging = true
    stage.classList.add('dragging')
  }
  if (dragging) {
    event.preventDefault()
    lastPointerPoint = { x: event.screenX, y: event.screenY }
    if (lastPointerX !== null && event.screenX !== lastPointerX) {
      setSpriteAnimation(event.screenX > lastPointerX ? 'running-right' : 'running-left')
    }
    lastPointerX = event.screenX
    requestPetMove()
  }
})

stage.addEventListener('pointerup', finishPetDrag)
stage.addEventListener('pointercancel', finishPetDrag)
stage.addEventListener('lostpointercapture', finishPetDrag)
stage.addEventListener('dragstart', (event) => event.preventDefault())
stage.addEventListener('pointerenter', () => {
  if (!dragging) setSpriteAnimation('waving', 700)
})

micButton.addEventListener('pointerdown', (event) => event.stopPropagation())
micButton.addEventListener('click', async (event) => {
  event.stopPropagation()
  if (micRequestPending || !window.mymatePet?.startVoice) return
  micRequestPending = true
  micButton.classList.add('requesting')
  try {
    await window.mymatePet.startVoice()
  } finally {
    window.setTimeout(() => {
      micRequestPending = false
      micButton.classList.remove('requesting')
    }, 650)
  }
})

pet.addEventListener('click', async (event) => {
  if (window.performance.now() <= suppressClickUntil) {
    event.preventDefault()
    return
  }
  if (!window.mymatePet?.openMainWindow) return
  setSpriteAnimation('jumping', 840)
  pet.classList.add('opening')
  try {
    await window.mymatePet.openMainWindow()
  } finally {
    window.setTimeout(() => pet.classList.remove('opening'), 420)
  }
})

function updateSpeechBubbleInsight() {
  const speechBubble = document.querySelector('.pet-speech')
  if (!speechBubble) return

  try {
    const settings = readPetSettings()
    const userName = settings.userName || 'there'
    
    const rawTasks = localStorage.getItem('mymate_tasks')
    const rawHabits = localStorage.getItem('mymate_habits')

    if (rawTasks) {
      const tasks = JSON.parse(rawTasks)
      const pendingToday = tasks.filter(t => !t.completed).length
      if (pendingToday > 0) {
        speechBubble.textContent = `${userName}, you have ${pendingToday} open task${pendingToday === 1 ? '' : 's'}. Click me when you are ready.`
        return
      }
    }

    if (rawHabits) {
      const habits = JSON.parse(rawHabits)
      const activeStreakHabit = habits.find(h => h.streak > 0 || (h.completedDates && h.completedDates.length > 0))
      if (activeStreakHabit) {
        const streak = activeStreakHabit.streak || activeStreakHabit.completedDates.length
        speechBubble.textContent = `You've completed ${streak} days of your ${activeStreakHabit.name} habit. Keep it going!`
        return
      }
    }

    speechBubble.textContent = 'Click to open · drag to move'
  } catch (err) {
    speechBubble.textContent = 'Click to open · drag to move'
  }
}

// Update bubble initially and every 15 seconds
updateSpeechBubbleInsight()
setInterval(updateSpeechBubbleInsight, 15000)

