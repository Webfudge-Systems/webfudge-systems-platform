'use client'

import { useEffect, useRef } from 'react'
import { clsx } from 'clsx'

/**
 * The assistant's face: a dot-matrix orb. The same dots move between every state.
 *   idle     slow turn
 *   thinking the surface bubbles outward
 *   working  one ring of dots runs around the orb, on a changing axis
 *   success  slow turn with a stronger glow
 *   stuck    the dots lock into a still cube: waiting for the user
 * Drawn on one canvas. The colour comes from the element's text colour (the accent).
 */

const SIZES = { sm: 24, md: 72, lg: 152 }
const LABELS = { idle: 'ready', thinking: 'thinking', working: 'working', success: 'done', stuck: 'waiting for you' }
const TAU = Math.PI * 2
const CUBE_YAW = Math.PI / 4
const CUBE_PITCH = Math.atan(Math.SQRT1_2) // isometric: the cube reads as a clean hexagon
const RING_AXES = [[0, 1, 0], [1, 0, 0], [0.7, 0.7, 0.15], [0, 0.25, 1], [-0.65, 0.55, 0.5]]

const norm = ([x, y, z]) => {
  const l = Math.hypot(x, y, z) || 1
  return [x / l, y / l, z / l]
}

/** `k` dots along each cube edge face, and the same number laid out as latitude rings on a sphere. */
function buildDots(k) {
  const cube = []
  const step = 2 / k
  for (let axis = 0; axis < 3; axis += 1) {
    for (const side of [-1, 1]) {
      for (let i = 0; i < k; i += 1) {
        for (let j = 0; j < k; j += 1) {
          const p = [0, 0, 0]
          p[axis] = side
          p[(axis + 1) % 3] = -1 + step * (i + 0.5)
          p[(axis + 2) % 3] = -1 + step * (j + 0.5)
          cube.push({ p, axis, side })
        }
      }
    }
  }

  const n = cube.length
  const rings = Math.max(5, Math.round(Math.sqrt(n * 0.75)))
  const weights = Array.from({ length: rings }, (_, i) => Math.sin((Math.PI * (i + 0.5)) / rings))
  const total = weights.reduce((a, b) => a + b, 0)
  const sphere = []
  let used = 0
  let acc = 0
  weights.forEach((w, i) => {
    acc += (w / total) * n
    const count = Math.round(acc) - used
    used += count
    const lat = (Math.PI * (i + 0.5)) / rings
    for (let j = 0; j < count; j += 1) {
      const lon = (TAU * (j + (i % 2) * 0.5)) / count
      sphere.push([Math.sin(lat) * Math.cos(lon), Math.cos(lat), Math.sin(lat) * Math.sin(lon)])
    }
  })

  // Pair each sphere dot with the nearest free cube dot, so the morph never crosses itself.
  const free = new Set(cube.map((_, i) => i))
  return sphere.map((s) => {
    let best = -1
    let bestD = Infinity
    for (const i of free) {
      const c = norm(cube[i].p)
      const d = (c[0] - s[0]) ** 2 + (c[1] - s[1]) ** 2 + (c[2] - s[2]) ** 2
      if (d < bestD) {
        bestD = d
        best = i
      }
    }
    free.delete(best)
    return { s, c: cube[best] }
  })
}

const dotCache = new Map()
const dotsFor = (size) => {
  const k = size < 40 ? 3 : size < 110 ? 5 : 7
  if (!dotCache.has(k)) dotCache.set(k, buildDots(k))
  return dotCache.get(k)
}

const targets = (state) => ({
  thinking: state === 'thinking' ? 1 : 0,
  working: state === 'working' ? 1 : 0,
  glow: state === 'success' ? 1 : state === 'stuck' ? 0.25 : 0.45,
  cube: state === 'stuck' ? 1 : 0,
})

const SPIN = { idle: 0.22, thinking: 0.4, working: 0.12, success: 0.3, stuck: 0 }

/**
 * `from` is the state to morph from when the orb appears. Pass the same `memory` ref to two orbs
 * and the second carries on exactly where the first one was.
 */
export function NexaOrb({ state = 'idle', size = 'md', animate = true, from, memory, label, className }) {
  const px = typeof size === 'number' ? size : SIZES[size] || SIZES.md
  const canvasRef = useRef(null)
  const stateRef = useRef(state)
  const wakeRef = useRef(null)
  const ownMemory = useRef(null)
  const store = memory || ownMemory

  stateRef.current = state
  useEffect(() => {
    wakeRef.current?.()
  }, [state])

  useEffect(() => {
    const canvas = canvasRef.current
    const ctx = canvas?.getContext('2d')
    if (!ctx) return undefined
    const dpr = Math.min(2, window.devicePixelRatio || 1)
    const box = px * 1.5 // room for the glow and the bubbling dots
    canvas.width = Math.round(box * dpr)
    canvas.height = Math.round(box * dpr)
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0)

    const color = getComputedStyle(canvas).color
    const rgb = (color.match(/[\d.]+/g) || [0, 0, 0]).slice(0, 3).join(',')
    const dots = dotsFor(px)
    const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches

    if (!store.current) {
      store.current = { ...targets(from || stateRef.current), yaw: 0.6, pitch: 0.32, t: 0 }
    }
    const m = store.current

    let frame = 0
    let last = 0
    let visible = true

    const draw = () => {
      const c = box / 2
      const R = px * 0.42
      const cubeHalf = R * 0.74
      const t = m.t
      ctx.clearRect(0, 0, box, box)

      if (px >= 40) {
        const breathe = 1 + 0.06 * m.glow * Math.sin(t * 1.4)
        const g = ctx.createRadialGradient(c, c, R * 0.2, c, c, c * breathe)
        g.addColorStop(0, `rgba(${rgb},${0.06 + 0.12 * m.glow})`)
        g.addColorStop(0.55, `rgba(${rgb},${0.03 + 0.06 * m.glow})`)
        g.addColorStop(1, `rgba(${rgb},0)`)
        ctx.fillStyle = g
        ctx.fillRect(0, 0, box, box)
      }
      ctx.fillStyle = color

      const cy = Math.cos(m.yaw)
      const sy = Math.sin(m.yaw)
      const cp = Math.cos(m.pitch)
      const sp = Math.sin(m.pitch)
      const rotate = ([x, y, z]) => {
        const x1 = x * cy + z * sy
        const z1 = -x * sy + z * cy
        return [x1, y * cp - z1 * sp, y * sp + z1 * cp]
      }
      const dot = (x, y, r, alpha) => {
        if (alpha <= 0.02 || r <= 0.1) return
        ctx.globalAlpha = Math.min(1, alpha)
        ctx.beginPath()
        ctx.arc(c + x, c - y, r, 0, TAU)
        ctx.fill()
      }
      const unit = px < 40 ? 1.05 : Math.max(0.8, px / 120)

      for (const { s, c: cube } of dots) {
        // Three slow waves over the surface; only the crests push out, so it reads as bubbling.
        const wave =
          Math.sin(s[0] * 4.1 + t * 2.3) * Math.sin(s[1] * 3.7 - t * 1.7) +
          Math.sin(s[2] * 5.2 + t * 2.9 + s[0] * 2) * 0.6 +
          Math.sin((s[1] + s[2]) * 6.3 - t * 3.4) * 0.35
        const bubble = m.thinking * Math.max(0, wave)
        const lift = 1 + bubble * 0.15
        const k = m.cube
        const p = rotate([
          s[0] * R * lift * (1 - k) + cube.p[0] * cubeHalf * k,
          s[1] * R * lift * (1 - k) + cube.p[1] * cubeHalf * k,
          s[2] * R * lift * (1 - k) + cube.p[2] * cubeHalf * k,
        ])
        const depth = Math.max(0, Math.min(1, (p[2] / R + 1) / 2))
        const normal = [0, 0, 0]
        normal[cube.axis] = cube.side
        const facing = rotate(normal)
        // Cube faces: top lightest, then left, then right; hidden faces all but vanish.
        const face = facing[2] > 0.05 ? (facing[1] > 0.3 ? 0.55 : facing[0] < 0 ? 0.8 : 1) : 0.05
        const ball = 0.18 + 0.82 * depth * depth
        const alpha = (ball * (1 - k) + face * k) * (1 - 0.6 * m.working)
        const r = unit * (0.5 + 1.15 * depth + bubble * 0.7) * (1 - k) + unit * 1.35 * k
        dot(p[0], p[1], r, alpha + bubble * 0.2)
      }

      if (m.working > 0.02) {
        // The ring's axis glides from one tilt to the next: flat, upright, diagonal.
        const at = t / 1.6
        const i = Math.floor(at)
        const u = Math.min(1, (at - i) / 0.6)
        const e = u * u * (3 - 2 * u)
        const a = norm(RING_AXES[i % RING_AXES.length])
        const b = norm(RING_AXES[(i + 1) % RING_AXES.length])
        const axis = norm([a[0] + (b[0] - a[0]) * e, a[1] + (b[1] - a[1]) * e, a[2] + (b[2] - a[2]) * e])
        const side = norm(Math.abs(axis[1]) < 0.9 ? [axis[2], 0, -axis[0]] : [0, -axis[2], axis[1]])
        const up = [
          axis[1] * side[2] - axis[2] * side[1],
          axis[2] * side[0] - axis[0] * side[2],
          axis[0] * side[1] - axis[1] * side[0],
        ]
        const count = px < 40 ? 12 : px < 110 ? 28 : 46
        for (let j = 0; j < count; j += 1) {
          const angle = (TAU * j) / count + t * 2.6
          const ca = Math.cos(angle) * R * 1.04
          const sa = Math.sin(angle) * R * 1.04
          const p = rotate([side[0] * ca + up[0] * sa, side[1] * ca + up[1] * sa, side[2] * ca + up[2] * sa])
          const depth = Math.max(0, Math.min(1, (p[2] / R + 1) / 2))
          const tail = 0.35 + 0.65 * (j / count)
          dot(p[0], p[1], unit * (0.9 + 1.5 * depth), m.working * tail * (0.35 + 0.65 * depth))
        }
      }
      ctx.globalAlpha = 1
    }

    // Moves every value towards the current state (~half a second). True once nothing is moving.
    const step = (dt) => {
      const goal = targets(stateRef.current)
      const ease = 1 - Math.exp(-dt * 6)
      let still = true
      for (const key of Object.keys(goal)) {
        m[key] += (goal[key] - m[key]) * ease
        if (Math.abs(goal[key] - m[key]) > 0.004) still = false
        else m[key] = goal[key]
      }
      m.t += dt
      if (stateRef.current === 'stuck') {
        const yawGoal = CUBE_YAW + Math.round((m.yaw - CUBE_YAW) / (Math.PI / 2)) * (Math.PI / 2)
        m.yaw += (yawGoal - m.yaw) * ease
        m.pitch += (CUBE_PITCH - m.pitch) * ease
        return still && Math.abs(yawGoal - m.yaw) < 0.004 && Math.abs(CUBE_PITCH - m.pitch) < 0.004
      }
      m.yaw += SPIN[stateRef.current] * dt
      m.pitch += (0.32 - m.pitch) * ease
      return false
    }

    const loop = (now) => {
      frame = 0
      // 30 fps is plenty while nothing but the slow turn is happening.
      const calm = stateRef.current === 'idle' && m.thinking === 0 && m.working === 0 && m.cube === 0
      if (last && calm && now - last < 32) {
        frame = requestAnimationFrame(loop)
        return
      }
      const dt = last ? Math.min(0.05, (now - last) / 1000) : 0.016
      last = now
      const settled = step(dt)
      draw()
      if (!settled && visible) frame = requestAnimationFrame(loop)
    }

    const wake = () => {
      if (reduced || !animate) {
        const goal = targets(stateRef.current)
        Object.assign(m, goal, { thinking: 0 })
        const still = stateRef.current === 'stuck'
        Object.assign(m, { yaw: still ? CUBE_YAW : 0.6, pitch: still ? CUBE_PITCH : 0.32 })
        draw()
        return
      }
      if (!frame && visible) {
        last = 0
        frame = requestAnimationFrame(loop)
      }
    }
    wakeRef.current = wake
    draw()
    wake()

    const watcher =
      typeof IntersectionObserver !== 'undefined'
        ? new IntersectionObserver(([entry]) => {
            visible = entry.isIntersecting
            if (visible) wake()
          })
        : null
    watcher?.observe(canvas)

    return () => {
      watcher?.disconnect()
      cancelAnimationFrame(frame)
      wakeRef.current = null
    }
  }, [px, store, from, animate])

  const box = px * 1.5
  return (
    <canvas
      ref={canvasRef}
      role="img"
      aria-label={label || `Assistant ${LABELS[state] || 'ready'}`}
      className={clsx('pointer-events-none shrink-0 text-accent', className)}
      // The glow spills past the dots; negative margin keeps the layout box at `size`.
      style={{ width: box, height: box, margin: -px * 0.25 }}
    />
  )
}

export default NexaOrb
