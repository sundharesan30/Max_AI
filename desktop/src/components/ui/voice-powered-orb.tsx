import { Color, Mesh, Program, Renderer, Sphere } from 'ogl'
import React, { useEffect, useRef, useState } from 'react'
import { cn } from '../../lib/utils'

export interface VoicePoweredOrbProps {
  isListening?: boolean
  externalAudioLevel?: number
  colors?: string[]
  className?: string
  style?: React.CSSProperties
  onStateChange?: (state: { isListening: boolean; audioLevel: number }) => void
}

const vertexShader = `#version 300 es
in vec3 position;
in vec3 normal;
in vec2 uv;

uniform mat4 modelViewMatrix;
uniform mat4 projectionMatrix;
uniform mat3 normalMatrix;
uniform float uTime;
uniform float uAudioLevel;

out vec3 vNormal;
out vec2 vUv;
out vec3 vPosition;

// Simplex-like noise helper
vec3 mod289(vec3 x) { return x - floor(x * (1.0 / 289.0)) * 289.0; }
vec4 mod289(vec4 x) { return x - floor(x * (1.0 / 289.0)) * 289.0; }
vec4 permute(vec4 x) { return mod289(((x*34.0)+1.0)*x); }
vec4 taylorInvSqrt(vec4 r) { return 1.79284291400159 - 0.85373472095314 * r; }

float snoise(vec3 v) {
  const vec2 C = vec2(1.0/6.0, 1.0/3.0);
  const vec4 D = vec4(0.0, 0.5, 1.0, 2.0);
  vec3 i  = floor(v + dot(v, C.yyy));
  vec3 x0 = v - i + dot(i, C.xxx);
  vec3 g = step(x0.yzx, x0.xyz);
  vec3 l = 1.0 - g;
  vec3 i1 = min(g.xyz, l.zxy);
  vec3 i2 = max(g.xyz, l.zxy);
  vec3 x1 = x0 - i1 + C.xxx;
  vec3 x2 = x0 - i2 + C.yyy;
  vec3 x3 = x0 - D.yyy;
  i = mod289(i);
  vec4 p = permute(permute(permute(
             i.z + vec4(0.0, i1.z, i2.z, 1.0))
           + i.y + vec4(0.0, i1.y, i2.y, 1.0))
           + i.x + vec4(0.0, i1.x, i2.x, 1.0));
  float n_ = 0.142857142857;
  vec3 ns = n_ * D.wyz - D.xzx;
  vec4 j = p - 49.0 * floor(p * ns.z);
  vec4 x_ = floor(j * ns.z);
  vec4 y_ = floor(j - 7.0 * x_);
  vec4 x = x_ *ns.x + ns.yyyy;
  vec4 y = y_ *ns.x + ns.yyyy;
  vec4 h = 1.0 - abs(x) - abs(y);
  vec4 b0 = vec4(x.xy, y.xy);
  vec4 b1 = vec4(x.zw, y.zw);
  vec4 s0 = floor(b0)*2.0 + 1.0;
  vec4 s1 = floor(b1)*2.0 + 1.0;
  vec4 sh = -step(h, vec4(0.0));
  vec4 a0 = b0.xzyw + s0.xzyw*sh.xxyy;
  vec4 a1 = b1.xzyw + s1.xzyw*sh.zzww;
  vec3 p0 = vec3(a0.xy, h.x);
  vec3 p1 = vec3(a0.zw, h.y);
  vec3 p2 = vec3(a1.xy, h.z);
  vec3 p3 = vec3(a1.zw, h.w);
  vec4 norm = taylorInvSqrt(vec4(dot(p0,p0), dot(p1,p1), dot(p2, p2), dot(p3,p3)));
  p0 *= norm.x; p1 *= norm.y; p2 *= norm.z; p3 *= norm.w;
  vec4 m = max(0.6 - vec4(dot(x0,x0), dot(x1,x1), dot(x2,x2), dot(x3,x3)), 0.0);
  m = m * m;
  return 42.0 * dot(m*m, vec4(dot(p0,x0), dot(p1,x1), dot(p2,x2), dot(p3,x3)));
}

void main() {
  vUv = uv;
  vNormal = normalize(normalMatrix * normal);
  
  float noise = snoise(position * 2.2 + vec3(uTime * 0.45));
  float displacement = noise * (0.08 + uAudioLevel * 0.28);
  vec3 newPosition = position + normal * displacement;
  
  vPosition = newPosition;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(newPosition, 1.0);
}
`

const fragmentShader = `#version 300 es
precision highp float;

in vec3 vNormal;
in vec2 vUv;
in vec3 vPosition;

uniform float uTime;
uniform float uAudioLevel;
uniform vec3 uColorBase;
uniform vec3 uColorAccent;

out vec4 fragColor;

void main() {
  vec3 normal = normalize(vNormal);
  vec3 viewDir = vec3(0.0, 0.0, 1.0);
  
  // Fresnel glow edge
  float fresnel = pow(1.0 - abs(dot(normal, viewDir)), 2.5);
  
  float pulse = sin(uTime * 2.0 + vPosition.y * 3.0) * 0.5 + 0.5;
  vec3 color = mix(uColorBase, uColorAccent, fresnel * 0.75 + pulse * 0.25 + uAudioLevel * 0.4);
  
  float alpha = smoothstep(0.0, 0.2, fresnel) * 0.85 + 0.15;
  fragColor = vec4(color, alpha);
}
`

export default function VoicePoweredOrb({
  isListening: externalIsListening = false,
  externalAudioLevel = 0,
  colors = ['#14151A', '#F5D94E'],
  className = '',
  style,
  onStateChange,
}: VoicePoweredOrbProps) {
  const containerRef = useRef<HTMLDivElement>(null)
  const [internalListening, setInternalListening] = useState(false)
  const [internalAudioLevel, setInternalAudioLevel] = useState(0)

  const listening = externalIsListening || internalListening
  const currentAudioLevel = externalAudioLevel > 0 ? externalAudioLevel : internalAudioLevel

  // Use refs for WebGL and Audio instances to ensure strictly single instances and zero memory leaks
  const propsRef = useRef({ listening, currentAudioLevel, colors })
  propsRef.current = { listening, currentAudioLevel, colors }

  const audioCtxRef = useRef<AudioContext | null>(null)
  const streamRef = useRef<MediaStream | null>(null)

  // Notify state changes if requested
  useEffect(() => {
    onStateChange?.({ isListening: listening, audioLevel: currentAudioLevel })
  }, [listening, currentAudioLevel, onStateChange])

  // Single WebGL initialization and cleanup effect
  useEffect(() => {
    const container = containerRef.current
    if (!container || typeof window === 'undefined') return undefined

    let renderer: Renderer | null = null
    let animationId = 0

    try {
      renderer = new Renderer({
        alpha: true,
        premultipliedAlpha: true,
        antialias: true,
        dpr: Math.min(window.devicePixelRatio || 1, 2),
        powerPreference: 'low-power',
      })
    } catch {
      container.dataset.webglUnavailable = 'true'
      return undefined
    }

    const gl = renderer.gl
    gl.clearColor(0, 0, 0, 0)
    gl.enable(gl.BLEND)
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA)

    const geometry = new Sphere(gl, { radius: 1, detail: 48 })
    const baseColorObj = new Color(colors[0] || '#14151A')
    const accentColorObj = new Color(colors[1] || '#F5D94E')

    const program = new Program(gl, {
      vertex: vertexShader,
      fragment: fragmentShader,
      uniforms: {
        uTime: { value: 0 },
        uAudioLevel: { value: 0 },
        uColorBase: { value: [baseColorObj.r, baseColorObj.g, baseColorObj.b] },
        uColorAccent: { value: [accentColorObj.r, accentColorObj.g, accentColorObj.b] },
      },
    })

    const mesh = new Mesh(gl, { geometry, program })
    container.appendChild(gl.canvas)

    const resizeObserver = new ResizeObserver(([entry]) => {
      const width = Math.max(1, Math.round(entry.contentRect.width))
      const height = Math.max(1, Math.round(entry.contentRect.height))
      if (renderer) {
        renderer.setSize(width, height)
      }
    })
    resizeObserver.observe(container)

    let lastTime = 0
    const frameInterval = 1000 / 60

    const renderLoop = (time: number) => {
      animationId = requestAnimationFrame(renderLoop)
      if (document.hidden || time - lastTime < frameInterval) return
      lastTime = time

      const { currentAudioLevel: level } = propsRef.current
      program.uniforms.uTime.value = time * 0.001
      program.uniforms.uAudioLevel.value = level

      // Subtle slow rotation
      mesh.rotation.y = time * 0.0003
      mesh.rotation.x = Math.sin(time * 0.0002) * 0.15

      if (renderer) {
        renderer.render({ scene: mesh })
      }
    }

    animationId = requestAnimationFrame(renderLoop)

    return () => {
      cancelAnimationFrame(animationId)
      resizeObserver.disconnect()
      if (gl.canvas.parentNode === container) {
        container.removeChild(gl.canvas)
      }
      const loseExt = gl.getExtension('WEBGL_lose_context')
      loseExt?.loseContext()
    }
  }, [colors])

  // Internal microphone handler if toggled
  const toggleMic = async () => {
    if (internalListening) {
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((track) => track.stop())
        streamRef.current = null
      }
      if (audioCtxRef.current) {
        await audioCtxRef.current.close().catch(() => {})
        audioCtxRef.current = null
      }
      setInternalListening(false)
      setInternalAudioLevel(0)
    } else {
      try {
        const stream = await navigator.mediaDevices.getUserMedia({ audio: true })
        streamRef.current = stream

        const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext
        const audioCtx = new AudioCtx()
        audioCtxRef.current = audioCtx

        const source = audioCtx.createMediaStreamSource(stream)
        const analyser = audioCtx.createAnalyser()
        analyser.fftSize = 64
        source.connect(analyser)

        const dataArray = new Uint8Array(analyser.frequencyBinCount)
        setInternalListening(true)

        let animId = 0
        const analyze = () => {
          if (!streamRef.current) return
          analyser.getByteFrequencyData(dataArray)
          let sum = 0
          for (let i = 0; i < dataArray.length; i++) {
            sum += dataArray[i]
          }
          const avg = sum / dataArray.length / 255
          setInternalAudioLevel(avg)
          animId = requestAnimationFrame(analyze)
        }
        analyze()
      } catch (err) {
        console.warn('Microphone access unavailable or denied:', err)
      }
    }
  }

  // Teardown microphone audio context on component unmount
  useEffect(() => {
    return () => {
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((track) => track.stop())
        streamRef.current = null
      }
      if (audioCtxRef.current) {
        audioCtxRef.current.close().catch(() => {})
        audioCtxRef.current = null
      }
    }
  }, [])

  return (
    <div
      ref={containerRef}
      onClick={toggleMic}
      role="button"
      tabIndex={0}
      title={listening ? 'Click to stop listening' : 'Click to start voice control'}
      className={cn(
        'relative flex items-center justify-center mx-auto cursor-pointer transition-all duration-300 select-none',
        // Responsive dimensions: Mobile 250px, Tablet 320px, Desktop 384px (w-96)
        'w-[250px] h-[250px] sm:w-[250px] sm:h-[250px] md:w-[320px] md:h-[320px] lg:w-[384px] lg:h-[384px]',
        className,
      )}
      style={style}
    />
  )
}
