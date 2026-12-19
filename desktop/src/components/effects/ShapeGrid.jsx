import { useEffect, useRef } from 'react'
import './ShapeGrid.css'

const directions = {
  right: [1, 0], left: [-1, 0], up: [0, -1], down: [0, 1], diagonal: [1, 1],
}

export default function ShapeGrid({
  direction = 'diagonal',
  speed = 0.18,
  borderColor = 'rgba(34, 211, 238, 0.14)',
  squareSize = 48,
  hoverFillColor = 'rgba(124, 58, 237, 0.20)',
  shape = 'square',
  hoverTrailAmount = 0,
  interactive = false,
  className = '',
}) {
  const canvasRef = useRef(null)

  useEffect(() => {
    const canvas = canvasRef.current
    const context = canvas?.getContext('2d', { alpha: true })
    if (!canvas || !context) return undefined
    const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    const directionVector = directions[direction] || directions.diagonal
    const offset = { x: 0, y: 0 }
    const hover = { x: -1, y: -1 }
    const trail = []
    let animationFrame = 0
    let lastFrame = -Infinity
    let width = 1
    let height = 1
    const frameInterval = 1000 / 24

    const resize = () => {
      width = Math.max(1, Math.round(canvas.clientWidth))
      height = Math.max(1, Math.round(canvas.clientHeight))
      canvas.width = width
      canvas.height = height
    }
    const drawShape = (x, y, size) => {
      if (shape === 'circle') {
        context.beginPath(); context.arc(x + size / 2, y + size / 2, size * .38, 0, Math.PI * 2); context.stroke()
        return
      }
      if (shape === 'triangle') {
        context.beginPath(); context.moveTo(x + size / 2, y + size * .16); context.lineTo(x + size * .84, y + size * .82); context.lineTo(x + size * .16, y + size * .82); context.closePath(); context.stroke()
        return
      }
      context.strokeRect(x, y, size, size)
    }
    const draw = () => {
      context.clearRect(0, 0, width, height)
      context.strokeStyle = borderColor
      context.lineWidth = 1
      const columns = Math.ceil(width / squareSize) + 2
      const rows = Math.ceil(height / squareSize) + 2
      const startX = -squareSize + offset.x
      const startY = -squareSize + offset.y
      for (let column = 0; column < columns; column += 1) {
        for (let row = 0; row < rows; row += 1) {
          const x = startX + column * squareSize
          const y = startY + row * squareSize
          const keyX = Math.floor((x - offset.x) / squareSize)
          const keyY = Math.floor((y - offset.y) / squareSize)
          const isHover = keyX === hover.x && keyY === hover.y
          const trailIndex = trail.findIndex((cell) => cell.x === keyX && cell.y === keyY)
          if (isHover || trailIndex >= 0) {
            context.globalAlpha = isHover ? .9 : Math.max(.08, .42 - trailIndex * .08)
            context.fillStyle = hoverFillColor
            context.fillRect(x, y, squareSize, squareSize)
            context.globalAlpha = 1
          }
          drawShape(x, y, squareSize)
        }
      }
    }
    const animate = (time) => {
      animationFrame = requestAnimationFrame(animate)
      if (document.hidden || time - lastFrame < frameInterval) return
      lastFrame = time
      if (!reduceMotion) {
        offset.x = (offset.x + directionVector[0] * speed + squareSize) % squareSize
        offset.y = (offset.y + directionVector[1] * speed + squareSize) % squareSize
      }
      draw()
    }
    const handleVisibility = () => {
      cancelAnimationFrame(animationFrame)
      animationFrame = 0
      if (!document.hidden && !reduceMotion) animationFrame = requestAnimationFrame(animate)
    }
    const move = (event) => {
      if (!interactive) return
      const rect = canvas.getBoundingClientRect()
      const next = { x: Math.floor((event.clientX - rect.left - offset.x) / squareSize), y: Math.floor((event.clientY - rect.top - offset.y) / squareSize) }
      if (next.x !== hover.x || next.y !== hover.y) {
        if (hover.x >= 0 && hoverTrailAmount) trail.unshift({ ...hover })
        trail.splice(hoverTrailAmount)
        hover.x = next.x; hover.y = next.y
      }
    }
    const leave = () => { hover.x = -1; hover.y = -1 }
    const resizeObserver = new ResizeObserver(() => { resize(); draw() })
    resizeObserver.observe(canvas)
    document.addEventListener('visibilitychange', handleVisibility)
    if (interactive) { canvas.addEventListener('pointermove', move); canvas.addEventListener('pointerleave', leave) }
    resize(); draw()
    if (!reduceMotion) animationFrame = requestAnimationFrame(animate)
    return () => {
      cancelAnimationFrame(animationFrame)
      resizeObserver.disconnect()
      document.removeEventListener('visibilitychange', handleVisibility)
      canvas.removeEventListener('pointermove', move)
      canvas.removeEventListener('pointerleave', leave)
    }
  }, [direction, speed, borderColor, hoverFillColor, squareSize, shape, hoverTrailAmount, interactive])

  return <canvas ref={canvasRef} className={`shape-grid-canvas ${className}`.trim()} aria-hidden="true" />
}
