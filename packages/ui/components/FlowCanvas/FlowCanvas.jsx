'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { clsx } from 'clsx'
import { Maximize, Minus, Network, Plus, Redo2, Trash2, Undo2 } from 'lucide-react'
import { FlowNode, LineLabel } from './FlowNode'
import { FlowStepList, FLOW_STEP_MIME } from './FlowStepList'
import { boundsOf, handleX, linePath, widthOf } from './geometry'

const MIN_ZOOM = 0.35
const MAX_ZOOM = 1.6
const GRID = 8
const PICKER = { w: 288, h: 380 }
const NONE = []
const clamp = (v, a, b) => Math.min(b, Math.max(a, v))
const snap = (v) => Math.round(v / GRID) * GRID
const calm = () => typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
const ease = (t) => 1 - (1 - t) ** 3

function ToolButton({ title, onClick, disabled, children }) {
  return (
    <button type="button" title={title} aria-label={title} disabled={disabled} onClick={onClick} className="grid h-8 w-8 place-items-center rounded-full text-ink-2 transition-colors hover:bg-canvas hover:text-ink disabled:opacity-35 disabled:hover:bg-transparent">
      {children}
    </button>
  )
}

/**
 * The canvas every Fudge OS flow builder uses (Grow automations, Connect chatbot flows). It draws and edits;
 * the app owns the data and says what each step looks like.
 *
 * nodes: [{ id, x, y, kind: 'start'|'step'|'condition', icon, tint, eyebrow, title, body, problem, placeholder,
 *           result: { status: 'ok'|'wait'|'fail', text }, handles: [{ id, label, tone }] }]
 * edges: [{ id, source, handle, target }]
 * onAddStep(stepId, at, point): `at` is { edgeId }, { source, handle } or null (dropped on empty canvas).
 * live: small dashes travel along every line (the flow is switched on). litEdges: a Set of lines a test went through.
 */
export function FlowCanvas({
  nodes, edges, selectedId = null, onSelect, onMove, onConnect, onRemoveEdge, onRemoveNode, onDuplicateNode,
  stepGroups = NONE, onAddStep, onTidy, history, readOnly = false, live = false, litEdges, fitKey, corner, className, 'aria-label': ariaLabel = 'Flow',
}) {
  const wrap = useRef(null)
  const viewRef = useRef({ x: 0, y: 0, k: 1 })
  const glideTimer = useRef(0)
  const [view, setViewState] = useState(viewRef.current)
  const [glide, setGlide] = useState(false)
  const [sizes, setSizes] = useState({})
  const [pos, setPos] = useState(() => Object.fromEntries(nodes.map((n) => [n.id, { x: n.x, y: n.y }])))
  const [dragId, setDragId] = useState(null)
  const [hoverNode, setHoverNode] = useState(null)
  const [hoverEdge, setHoverEdge] = useState(null)
  const [edgeSel, setEdgeSel] = useState(null)
  const [wire, setWire] = useState(null)
  const [picker, setPicker] = useState(null)
  const [dropAt, setDropAt] = useState(null)
  const [guide, setGuide] = useState(null)
  /** What the pointer handlers read, so they never work with an old render. */
  const now = useRef({})
  now.current = { nodes, pos, sizes, onSelect, onMove, onConnect, readOnly, selectedId }

  // ── view ────────────────────────────────────────────────────────────────
  const setView = useCallback((next, smooth = false) => {
    const v = typeof next === 'function' ? next(viewRef.current) : next
    viewRef.current = v
    setViewState(v)
    clearTimeout(glideTimer.current)
    const soft = smooth && !calm()
    setGlide(soft)
    if (soft) glideTimer.current = setTimeout(() => setGlide(false), 340)
  }, [])
  const toCanvas = useCallback((clientX, clientY) => {
    const r = wrap.current.getBoundingClientRect()
    const v = viewRef.current
    return { x: (clientX - r.left - v.x) / v.k, y: (clientY - r.top - v.y) / v.k }
  }, [])
  const zoomAt = useCallback((factor, cx, cy, smooth) => {
    setView((v) => {
      const k = clamp(v.k * factor, MIN_ZOOM, MAX_ZOOM)
      return { k, x: cx - ((cx - v.x) * k) / v.k, y: cy - ((cy - v.y) * k) / v.k }
    }, smooth)
  }, [setView])
  const zoomBy = (factor) => {
    const r = wrap.current.getBoundingClientRect()
    zoomAt(factor, r.width / 2, r.height / 2, true)
  }
  const fit = useCallback((smooth = true, at) => {
    const el = wrap.current
    const b = el && boundsOf(now.current.nodes, at || now.current.pos, now.current.sizes)
    if (!b) return
    const [W, H] = [el.clientWidth, el.clientHeight]
    const [top, bottom] = [72, 104]
    const room = H - top - bottom
    const k = clamp(Math.min((W - 80) / (b.x1 - b.x0), room / (b.y1 - b.y0)), 0.6, 1)
    const height = (b.y1 - b.y0) * k
    setView({ k, x: (W - (b.x1 + b.x0) * k) / 2, y: top + Math.max(0, room - height) / 2.6 - b.y0 * k }, smooth)
  }, [setView])

  useEffect(() => {
    const el = wrap.current
    const onWheel = (e) => {
      if (e.target.closest('[data-flow-popover]')) return
      e.preventDefault()
      const r = el.getBoundingClientRect()
      const unit = e.deltaMode === 1 ? 16 : 1
      if (e.ctrlKey || e.metaKey) zoomAt(Math.exp(-clamp(e.deltaY * unit, -60, 60) * 0.008), e.clientX - r.left, e.clientY - r.top)
      else setView((v) => ({ ...v, x: v.x - (e.shiftKey ? e.deltaY : e.deltaX) * unit, y: v.y - (e.shiftKey ? 0 : e.deltaY) * unit }))
      setPicker(null)
    }
    el.addEventListener('wheel', onWheel, { passive: false })
    return () => el.removeEventListener('wheel', onWheel)
  }, [setView, zoomAt])

  // Frame everything once the first sizes are known, and again when the app loads another flow.
  const framed = useRef(null)
  const ready = nodes.length > 0 && nodes.every((n) => sizes[n.id])
  useEffect(() => {
    if (!ready || framed.current === `${fitKey}`) return
    const first = framed.current === null
    framed.current = `${fitKey}`
    fit(!first, Object.fromEntries(nodes.map((n) => [n.id, { x: n.x, y: n.y }])))
  }, [ready, fitKey, fit, nodes])

  // Keep the selected step in sight when the settings panel opens beside it.
  useEffect(() => {
    if (!selectedId) return undefined
    const t = setTimeout(() => {
      const { nodes: ns, pos: p, sizes: sz } = now.current
      const n = ns.find((q) => q.id === selectedId)
      if (!n || !p[selectedId] || !wrap.current) return
      const v = viewRef.current
      const [W, H] = [wrap.current.clientWidth, wrap.current.clientHeight]
      const [l, t0] = [p[selectedId].x * v.k + v.x, p[selectedId].y * v.k + v.y]
      const [r, b] = [l + widthOf(n) * v.k, t0 + (sz[selectedId]?.h || 90) * v.k]
      const dx = l < 24 ? 24 - l : r > W - 24 ? W - 24 - r : 0
      const dy = t0 < 64 ? 64 - t0 : b > H - 120 ? H - 120 - b : 0
      if (dx || dy) setView({ ...v, x: v.x + dx, y: v.y + dy }, true)
    }, 60)
    return () => clearTimeout(t)
  }, [selectedId, setView])

  // ── sizes and positions ─────────────────────────────────────────────────
  const observer = useRef(null)
  const elements = useRef(new Map())
  const measure = useCallback((id, el) => {
    if (typeof ResizeObserver === 'undefined') return
    observer.current ||= new ResizeObserver((entries) => {
      setSizes((s) => {
        let next = s
        for (const { target } of entries) {
          const nid = target.closest('[data-flow-node]')?.dataset.flowNode
          const box = { w: target.offsetWidth, h: target.offsetHeight }
          if (nid && (next[nid]?.w !== box.w || next[nid]?.h !== box.h)) next = { ...next, [nid]: box }
        }
        return next
      })
    })
    const old = elements.current.get(id)
    if (old === el) return
    if (old) observer.current.unobserve(old)
    if (el) {
      observer.current.observe(el)
      elements.current.set(id, el)
    } else elements.current.delete(id)
  }, [])

  // Steps glide to a new place (tidy, undo, a step inserted above); the lines follow because both read `pos`.
  const frame = useRef(0)
  useEffect(() => {
    const from = now.current.pos
    const goal = Object.fromEntries(nodes.map((n) => [n.id, { x: n.x, y: n.y }]))
    const moving = nodes.filter((n) => from[n.id] && (Math.abs(from[n.id].x - n.x) > 0.5 || Math.abs(from[n.id].y - n.y) > 0.5))
    if (!moving.length || calm()) {
      setPos(goal)
      return undefined
    }
    const start = performance.now()
    const tick = (at) => {
      const t = ease(clamp((at - start) / 280, 0, 1))
      const between = moving.map((n) => [n.id, { x: from[n.id].x + (n.x - from[n.id].x) * t, y: from[n.id].y + (n.y - from[n.id].y) * t }])
      setPos(t >= 1 ? goal : { ...goal, ...Object.fromEntries(between) })
      if (t < 1) frame.current = requestAnimationFrame(tick)
    }
    frame.current = requestAnimationFrame(tick)
    // A hidden tab runs no frames; make sure the steps still arrive.
    const settle = setTimeout(() => setPos(goal), 600)
    return () => {
      cancelAnimationFrame(frame.current)
      clearTimeout(settle)
    }
  }, [nodes])

  // ── pointer work: pan, move a step, draw a line ─────────────────────────
  const track = useCallback((move, up) => {
    const end = (e) => {
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', end)
      window.removeEventListener('pointercancel', end)
      up?.(e)
    }
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', end)
    window.addEventListener('pointercancel', end)
  }, [])

  const onBackground = (e) => {
    if (e.button > 1 || e.target.closest('[data-flow-node], [data-flow-ui], [data-flow-popover]')) return
    wrap.current.focus({ preventScroll: true })
    const start = { x: e.clientX, y: e.clientY, view: viewRef.current }
    let moved = false
    track(
      (ev) => {
        const [dx, dy] = [ev.clientX - start.x, ev.clientY - start.y]
        if (!moved && Math.hypot(dx, dy) < 4) return
        moved = true
        setView({ ...start.view, x: start.view.x + dx, y: start.view.y + dy })
      },
      () => {
        if (moved) return
        setPicker(null)
        setEdgeSel(null)
        onSelect?.(null)
      }
    )
  }

  const onNodeDown = useCallback((e, id) => {
    if (e.button !== 0) return
    const { nodes: ns, readOnly: locked, pos: placed } = now.current
    const origin = placed[id]
    const start = toCanvas(e.clientX, e.clientY)
    const half = widthOf(ns.find((n) => n.id === id)) / 2
    const centres = ns.filter((n) => n.id !== id && placed[n.id]).map((n) => placed[n.id].x + widthOf(n) / 2)
    let at = null
    track(
      (ev) => {
        const p = toCanvas(ev.clientX, ev.clientY)
        if (locked || (!at && Math.hypot(p.x - start.x, p.y - start.y) * viewRef.current.k < 4)) return
        if (!at) setDragId(id)
        const next = { x: snap(origin.x + p.x - start.x), y: snap(origin.y + p.y - start.y) }
        // Line up with another step's centre when close, and show it.
        const near = centres.find((c) => Math.abs(c - next.x - half) < 9)
        if (near !== undefined) next.x = near - half
        setGuide(near ?? null)
        at = next
        setPos((q) => ({ ...q, [id]: next }))
      },
      () => {
        setGuide(null)
        setDragId(null)
        if (at) now.current.onMove?.(id, at.x, at.y)
        else {
          setEdgeSel(null)
          setPicker(null)
          now.current.onSelect?.(id)
        }
      }
    )
  }, [toCanvas, track])

  const openPicker = useCallback((clientX, clientY, at) => {
    const r = wrap.current.getBoundingClientRect()
    setPicker({
      at,
      point: toCanvas(clientX, clientY),
      left: clamp(clientX - r.left - PICKER.w / 2, 12, Math.max(12, r.width - PICKER.w - 12)),
      top: clamp(clientY - r.top + 18, 12, Math.max(12, r.height - PICKER.h - 12)),
    })
  }, [toCanvas])

  const onHandleDown = useCallback((e, source, handle, keyboard = false) => {
    if (keyboard) {
      const b = e.currentTarget.getBoundingClientRect()
      openPicker(b.left + b.width / 2, b.bottom, { source, handle })
      return
    }
    if (e.button !== 0) return
    e.preventDefault()
    e.stopPropagation()
    setPicker(null)
    const start = { x: e.clientX, y: e.clientY }
    let moved = false
    let over = null
    track(
      (ev) => {
        if (!moved && Math.hypot(ev.clientX - start.x, ev.clientY - start.y) < 5) return
        moved = true
        const hit = document.elementFromPoint(ev.clientX, ev.clientY)?.closest('[data-flow-node]')?.dataset.flowNode
        const n = now.current.nodes.find((q) => q.id === hit)
        over = n && n.kind !== 'start' && n.id !== source ? n.id : null
        setWire({ source, handle, over, ...toCanvas(ev.clientX, ev.clientY) })
      },
      (ev) => {
        setWire(null)
        if (moved && over) now.current.onConnect?.(source, handle, over)
        else openPicker(ev.clientX, ev.clientY, { source, handle })
      }
    )
  }, [openPicker, toCanvas, track])

  const pick = (item) => {
    onAddStep?.(item.id, picker?.at || null, picker?.point)
    setPicker(null)
  }

  /** The line or open end under the pointer while a step is dragged in from the palette. */
  const hitAt = (e) => {
    const el = document.elementFromPoint(e.clientX, e.clientY)
    const edgeId = el?.closest('[data-flow-edge]')?.dataset.flowEdge
    if (edgeId) return { edgeId }
    const stub = el?.closest('[data-flow-stub]')?.dataset.flowStub
    if (!stub) return null
    const cut = stub.indexOf('|')
    return { source: stub.slice(0, cut), handle: stub.slice(cut + 1) }
  }

  // ── lines ───────────────────────────────────────────────────────────────
  const byId = useMemo(() => Object.fromEntries(nodes.map((n) => [n.id, n])), [nodes])
  const outPoint = (id, handle) => {
    const n = byId[id]
    if (!n || !pos[id] || !sizes[id]) return null
    const i = Math.max(0, (n.handles || []).findIndex((h) => h.id === handle))
    return { x: pos[id].x + handleX(i, Math.max(1, n.handles?.length || 1), widthOf(n)), y: pos[id].y + sizes[id].h + 5, h: n.handles?.[i] }
  }
  const inPoint = (id) => (byId[id] && pos[id] ? { x: pos[id].x + widthOf(byId[id]) / 2, y: pos[id].y - 5 } : null)
  const rightSide = Math.max(0, ...nodes.map((n) => (pos[n.id]?.x || 0) + widthOf(n))) + 40
  const lines = edges
    .map((e) => {
      const a = outPoint(e.source, e.handle)
      const b = inPoint(e.target)
      return a && b ? { ...e, a, ...linePath(a, b, { labelled: Boolean(a.h?.label), sideX: rightSide }) } : null
    })
    .filter(Boolean)
  const openHandles = useMemo(() => {
    const used = new Set(edges.map((e) => `${e.source}|${e.handle}`))
    return Object.fromEntries(nodes.map((n) => [n.id, (n.handles || []).filter((h) => !used.has(`${n.id}|${h.id}`)).map((h) => h.id)]))
  }, [nodes, edges])

  const hoverTimer = useRef(0)
  const overEdge = (id) => {
    clearTimeout(hoverTimer.current)
    if (id) setHoverEdge(id)
    else hoverTimer.current = setTimeout(() => setHoverEdge(null), 140)
  }
  useEffect(() => {
    // React may run this twice on mount (strict mode): watch the cards again after the clean-up below.
    elements.current.forEach((el) => observer.current?.observe(el))
    return () => {
      observer.current?.disconnect()
      clearTimeout(hoverTimer.current)
      clearTimeout(glideTimer.current)
    }
  }, [])
  const wireFrom = wire && outPoint(wire.source, wire.handle)
  const wireTo = wire && (wire.over ? inPoint(wire.over) : wire)

  const onKeyDown = (e) => {
    if (e.target.closest('input, textarea, select, [data-flow-popover]')) return
    if (e.key === 'Escape') {
      setPicker(null)
      setEdgeSel(null)
      onSelect?.(null)
      return
    }
    if (readOnly) return
    if (e.key === 'Delete' || e.key === 'Backspace') {
      if (edgeSel) {
        onRemoveEdge?.(edgeSel)
        setEdgeSel(null)
      } else if (selectedId) onRemoveNode?.(selectedId)
      return
    }
    const step = { ArrowUp: [0, -GRID], ArrowDown: [0, GRID], ArrowLeft: [-GRID, 0], ArrowRight: [GRID, 0] }[e.key]
    if (step && selectedId && pos[selectedId]) {
      e.preventDefault()
      onMove?.(selectedId, pos[selectedId].x + step[0], pos[selectedId].y + step[1])
    }
  }

  return (
    <div
      ref={wrap}
      tabIndex={-1}
      role="application"
      aria-label={ariaLabel}
      onPointerDown={onBackground}
      onKeyDown={onKeyDown}
      onDragOver={(e) => {
        if (readOnly || !e.dataTransfer.types.includes(FLOW_STEP_MIME)) return
        e.preventDefault()
        e.dataTransfer.dropEffect = 'copy'
        const hit = hitAt(e) || {}
        setDropAt((d) => (JSON.stringify(d) === JSON.stringify(hit) ? d : hit))
      }}
      onDragLeave={(e) => {
        if (!wrap.current.contains(e.relatedTarget)) setDropAt(null)
      }}
      onDrop={(e) => {
        const id = e.dataTransfer.getData(FLOW_STEP_MIME)
        setDropAt(null)
        if (!id || readOnly) return
        e.preventDefault()
        onAddStep?.(id, hitAt(e), toCanvas(e.clientX, e.clientY))
      }}
      className={clsx('relative h-full w-full touch-none overflow-hidden bg-canvas focus:outline-none', wire && 'cursor-crosshair', dropAt && 'ring-2 ring-inset ring-accent/25', className)}
    >
      <div
        aria-hidden
        className="pointer-events-none absolute inset-0 text-ink-3/50"
        style={{ backgroundImage: 'radial-gradient(circle, currentColor 1px, transparent 1px)', backgroundSize: `${24 * view.k}px ${24 * view.k}px`, backgroundPosition: `${view.x}px ${view.y}px` }}
      />

      <div
        className={clsx('absolute left-0 top-0 origin-top-left', glide && 'transition-transform duration-300 ease-out', !ready && nodes.length > 0 && 'opacity-0')}
        style={{ transform: `translate(${view.x}px, ${view.y}px) scale(${view.k})` }}
      >
        <svg className="pointer-events-none absolute left-0 top-0 overflow-visible" width="1" height="1" aria-hidden>
          {guide != null ? <line x1={guide} x2={guide} y1={-4000} y2={4000} className="stroke-accent/50" strokeWidth={1 / view.k} strokeDasharray="4 4" /> : null}
          {lines.map((l) => {
            const lit = litEdges?.has(l.id)
            const strong = lit || edgeSel === l.id || hoverEdge === l.id || dropAt?.edgeId === l.id
            const near = [l.source, l.target].some((id) => id === hoverNode || id === selectedId)
            return (
              <g key={l.id}>
                <path d={l.d} pathLength="1" fill="none" strokeWidth="2" className={clsx('fudge-line transition-[stroke] duration-200', strong ? 'stroke-accent' : near ? 'stroke-ink-2' : 'stroke-ink-3/70')} />
                {live || near || strong ? <path d={l.d} fill="none" strokeWidth="2.5" strokeLinecap="round" className={clsx('fudge-flow', strong ? 'stroke-white/90' : 'stroke-accent')} /> : null}
                <path
                  d={l.d}
                  data-flow-edge={l.id}
                  data-flow-ui=""
                  fill="none"
                  stroke="transparent"
                  strokeWidth="22"
                  className="cursor-pointer"
                  style={{ pointerEvents: 'stroke' }}
                  onPointerEnter={() => overEdge(l.id)}
                  onPointerLeave={() => overEdge(null)}
                  onClick={() => {
                    setEdgeSel(l.id)
                    onSelect?.(null)
                    wrap.current.focus({ preventScroll: true })
                  }}
                />
              </g>
            )
          })}
          {wireFrom && wireTo ? <path d={linePath(wireFrom, wireTo).d} fill="none" strokeWidth="2" strokeLinecap="round" strokeDasharray={wire.over ? undefined : '5 6'} className="stroke-accent" /> : null}
        </svg>

        {nodes.map((n) => (
          <FlowNode
            key={n.id}
            node={n}
            x={(pos[n.id] || n).x}
            y={(pos[n.id] || n).y}
            selected={selectedId === n.id}
            dragging={dragId === n.id}
            target={wire?.over === n.id}
            faded={Boolean(wire) && n.kind === 'start' && wire.source !== n.id}
            openHandles={openHandles[n.id]}
            readOnly={readOnly}
            measure={measure}
            onPointerDown={onNodeDown}
            onHandleDown={onHandleDown}
            onSelect={onSelect}
            onDuplicate={onDuplicateNode}
            onRemove={onRemoveNode}
            onHover={setHoverNode}
          />
        ))}

        {lines.map((l) => (l.a.h?.label ? <LineLabel key={`t-${l.id}`} label={l.a.h.label} tone={l.a.h.tone} className="absolute -translate-x-1/2 -translate-y-1/2" style={{ left: l.a.x, top: l.a.y + 18 }} /> : null))}

        {!readOnly
          ? lines.filter((l) => l.id === hoverEdge || l.id === edgeSel).map((l) => (
              <div
                key={`c-${l.id}`}
                data-flow-ui
                onPointerEnter={() => overEdge(l.id)}
                onPointerLeave={() => overEdge(null)}
                className="fudge-fade absolute z-[15] flex -translate-x-1/2 -translate-y-1/2 items-center rounded-pill bg-white p-0.5 shadow-card ring-1 ring-line"
                style={{ left: l.mid.x, top: l.mid.y }}
              >
                {onAddStep ? (
                  <button type="button" title="Add a step here" aria-label="Add a step here" onClick={(e) => openPicker(e.clientX, e.clientY, { edgeId: l.id })} className="grid h-6 w-6 place-items-center rounded-full text-ink-2 hover:bg-accent hover:text-white">
                    <Plus className="h-3.5 w-3.5" />
                  </button>
                ) : null}
                <button type="button" title="Remove line" aria-label="Remove line" onClick={() => { onRemoveEdge?.(l.id); setEdgeSel(null); setHoverEdge(null) }} className="grid h-6 w-6 place-items-center rounded-full text-ink-2 hover:bg-rose-soft hover:text-rose-ink">
                  <Trash2 className="h-3 w-3" />
                </button>
              </div>
            ))
          : null}
      </div>

      {corner ? <div data-flow-ui className="absolute left-4 top-4 z-20 max-w-[calc(100%-2rem)]">{corner}</div> : null}

      <div data-flow-ui className="absolute bottom-4 left-1/2 z-20 flex -translate-x-1/2 items-center gap-0.5 rounded-pill bg-white p-1 shadow-card ring-1 ring-line">
        <ToolButton title="Zoom out" onClick={() => zoomBy(1 / 1.2)}><Minus className="h-4 w-4" /></ToolButton>
        <button type="button" title="Back to 100%" onClick={() => zoomBy(1 / viewRef.current.k)} className="w-12 rounded-pill py-1 text-xs font-medium tabular-nums text-ink-2 hover:text-ink">{Math.round(view.k * 100)}%</button>
        <ToolButton title="Zoom in" onClick={() => zoomBy(1.2)}><Plus className="h-4 w-4" /></ToolButton>
        <span className="mx-1 h-4 w-px bg-line" />
        <ToolButton title="Show everything" onClick={() => fit()}><Maximize className="h-4 w-4" /></ToolButton>
        {onTidy && !readOnly ? <ToolButton title="Tidy up" onClick={() => onTidy(now.current.sizes)}><Network className="h-4 w-4" /></ToolButton> : null}
        {history && !readOnly ? (
          <>
            <span className="mx-1 h-4 w-px bg-line" />
            <ToolButton title="Undo (Ctrl+Z)" disabled={!history.canUndo} onClick={history.undo}><Undo2 className="h-4 w-4" /></ToolButton>
            <ToolButton title="Redo (Ctrl+Shift+Z)" disabled={!history.canRedo} onClick={history.redo}><Redo2 className="h-4 w-4" /></ToolButton>
          </>
        ) : null}
      </div>

      {picker ? (
        <div
          data-flow-popover
          className="fudge-pop absolute z-40 overflow-hidden rounded-card bg-white shadow-[0_16px_40px_-16px_rgba(21,20,15,0.28)] ring-1 ring-line"
          style={{ left: picker.left, top: picker.top, width: PICKER.w, height: PICKER.h }}
          onKeyDown={(e) => {
            if (e.key !== 'Escape') return
            e.stopPropagation()
            setPicker(null)
            wrap.current.focus()
          }}
        >
          <FlowStepList groups={stepGroups.filter((g) => !g.startOnly)} onPick={pick} autoFocus className="h-full" searchPlaceholder="What happens next?" />
        </div>
      ) : null}
    </div>
  )
}

export default FlowCanvas
