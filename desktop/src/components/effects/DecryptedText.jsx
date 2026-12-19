import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { motion } from 'motion/react'
import './DecryptedText.css'

const srOnly = { position: 'absolute', width: '1px', height: '1px', padding: 0, margin: '-1px', overflow: 'hidden', clip: 'rect(0,0,0,0)', border: 0 }

export default function DecryptedText({
  text = '',
  speed = 50,
  maxIterations = 10,
  sequential = false,
  revealDirection = 'start',
  useOriginalCharsOnly = false,
  characters = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789!@#$%&*+',
  className = '',
  parentClassName = '',
  encryptedClassName = '',
  animateOn = 'hover',
  clickMode = 'once',
  ...props
}) {
  const [displayText, setDisplayText] = useState(text)
  const [animating, setAnimating] = useState(false)
  const [revealed, setRevealed] = useState(new Set())
  const [hasAnimated, setHasAnimated] = useState(false)
  const [decrypted, setDecrypted] = useState(animateOn !== 'click')
  const containerRef = useRef(null)
  const intervalRef = useRef(null)

  const availableChars = useMemo(() => useOriginalCharsOnly
    ? [...new Set(text.replace(/\s/g, '').split(''))]
    : characters.split(''), [characters, text, useOriginalCharsOnly])
  const scramble = useCallback((known) => text.split('').map((character, index) => {
    if (/\s/.test(character) || known.has(index)) return character
    return availableChars[Math.floor(Math.random() * availableChars.length)] || character
  }).join(''), [availableChars, text])
  const orderedIndices = useMemo(() => {
    if (revealDirection === 'end') return Array.from({ length: text.length }, (_, index) => text.length - index - 1)
    if (revealDirection === 'center') return Array.from({ length: text.length }, (_, index) => {
      const middle = Math.floor(text.length / 2)
      return index % 2 === 0 ? middle + index / 2 : middle - Math.ceil(index / 2)
    }).filter((index) => index >= 0 && index < text.length)
    return Array.from({ length: text.length }, (_, index) => index)
  }, [revealDirection, text.length])

  const start = useCallback(() => {
    if (animating || !text || globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return
    setRevealed(new Set())
    setDecrypted(false)
    setAnimating(true)
  }, [animating, text])
  const reset = useCallback(() => {
    clearInterval(intervalRef.current)
    setAnimating(false); setDisplayText(text); setRevealed(new Set()); setDecrypted(true)
  }, [text])

  useEffect(() => {
    if (!animating) return undefined
    let iteration = 0
    intervalRef.current = setInterval(() => {
      iteration += 1
      if (sequential) {
        const amount = Math.max(1, Math.ceil(text.length / Math.max(1, maxIterations)))
        setRevealed((current) => {
          const next = new Set(current)
          orderedIndices.slice(current.size, current.size + amount).forEach((index) => next.add(index))
          setDisplayText(scramble(next))
          if (next.size >= text.length) { clearInterval(intervalRef.current); setDisplayText(text); setAnimating(false); setDecrypted(true) }
          return next
        })
      } else {
        setDisplayText(scramble(new Set()))
        if (iteration >= maxIterations) { clearInterval(intervalRef.current); setDisplayText(text); setAnimating(false); setDecrypted(true) }
      }
    }, speed)
    return () => clearInterval(intervalRef.current)
  }, [animating, maxIterations, orderedIndices, scramble, sequential, speed, text])

  useEffect(() => {
    setDisplayText(text); setRevealed(new Set()); setDecrypted(animateOn !== 'click'); setHasAnimated(false)
  }, [animateOn, text])
  useEffect(() => {
    if (!['view', 'inViewHover'].includes(animateOn) || hasAnimated) return undefined
    const element = containerRef.current
    if (!element || typeof IntersectionObserver === 'undefined') return undefined
    const observer = new IntersectionObserver(([entry]) => {
      if (entry.isIntersecting) { start(); setHasAnimated(true); observer.disconnect() }
    }, { threshold: .1 })
    observer.observe(element)
    return () => observer.disconnect()
  }, [animateOn, hasAnimated, start])

  const interactions = animateOn === 'hover' || animateOn === 'inViewHover'
    ? { onMouseEnter: start, onMouseLeave: reset }
    : animateOn === 'click'
      ? { onClick: () => { if (clickMode === 'toggle' && decrypted) reset(); else start() } }
      : {}

  return <motion.span ref={containerRef} className={parentClassName} style={{ display: 'inline', whiteSpace: 'pre-wrap' }} {...interactions} {...props}>
    <span style={srOnly}>{text}</span>
    <span aria-hidden="true">{displayText.split('').map((character, index) => <span key={index} className={revealed.has(index) || (!animating && decrypted) ? className : encryptedClassName}>{character}</span>)}</span>
  </motion.span>
}
