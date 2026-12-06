'use client'

import { useCallback, useLayoutEffect, useRef, useState } from 'react'
import { X } from 'lucide-react'
import { NODE_META, handlesOf } from './nodeMeta'

const W = 230

/**
 * Minimal dependency-free flow canvas: drag nodes, click an output pill then a node to connect,
 * click the x on a line to remove it. (The crm automation canvas is bound to workflow node types, so only the idea is shared.)
 */
export default function FlowCanvas({ graph, selectedId, problems, connecting, onSelect, onMove, onConnectStart, onConnect, onDeleteEdge, readOnly }) {
  const wrap = useRef(null)
  const drag = useRef(null)
  const [pts, setPts] = useState({}) // "nodeId:handle" -> {x,y}; "in:nodeId" -> {x,y}

  const measure = useCallback(() => {
    if (!wrap.current) return
    const base = wrap.current.getBoundingClientRect()
    const next = {}
    wrap.current.querySelectorAll('[data-pt]').forEach((el) => {
      const r = el.getBoundingClientRect()
      next[el.getAttribute('data-pt')] = { x: r.left - base.left + wrap.current.scrollLeft + r.width / 2, y: r.top - base.top + wrap.current.scrollTop + r.height / 2 }
    })
    setPts((prev) => (JSON.stringify(prev) === JSON.stringify(next) ? prev : next))
  }, [])
  useLayoutEffect(() => { measure() })

  const onDown = (e, node) => {
    if (readOnly || e.target.closest('[data-nodrag]')) return
    drag.current = { id: node.id, dx: e.clientX - (node.position?.x || 0), dy: e.clientY - (node.position?.y || 0) }
    const move = (ev) => drag.current && onMove(drag.current.id, Math.max(0, ev.clientX - drag.current.dx), Math.max(0, ev.clientY - drag.current.dy))
    const up = () => { drag.current = null; window.removeEventListener('mousemove', move); window.removeEventListener('mouseup', up) }
    window.addEventListener('mousemove', move)
    window.addEventListener('mouseup', up)
  }

  const bad = new Set((problems || []).map((p) => p.nodeId).filter(Boolean))
  const maxX = Math.max(900, ...graph.nodes.map((n) => (n.position?.x || 0) + W + 80))
  const maxY = Math.max(600, ...graph.nodes.map((n) => (n.position?.y || 0) + 320))

  return (
    <div ref={wrap} className="relative h-full w-full overflow-auto rounded-xl border border-gray-200 bg-[radial-gradient(circle,#d1d5db_1px,transparent_1px)] [background-size:20px_20px] dark:border-neutral-800 dark:bg-neutral-950" onScroll={measure}>
      <div className="relative" style={{ width: maxX, height: maxY }} onClick={() => onSelect(null)}>
        <svg className="pointer-events-none absolute inset-0" width={maxX} height={maxY}>
          {graph.edges.map((ed) => {
            const a = pts[`${ed.source}:${ed.sourceHandle || 'out'}`]
            const b = pts[`in:${ed.target}`]
            if (!a || !b) return null
            const dy = Math.max(40, Math.abs(b.y - a.y) / 2)
            return <path key={`${ed.source}-${ed.sourceHandle}-${ed.target}`} d={`M${a.x},${a.y} C${a.x},${a.y + dy} ${b.x},${b.y - dy} ${b.x},${b.y}`} fill="none" stroke="#fb923c" strokeWidth="2" />
          })}
        </svg>
        {!readOnly && graph.edges.map((ed) => {
          const a = pts[`${ed.source}:${ed.sourceHandle || 'out'}`]
          const b = pts[`in:${ed.target}`]
          if (!a || !b) return null
          return (
            <button key={`x-${ed.source}-${ed.sourceHandle}-${ed.target}`} aria-label="Remove connection" title="Remove connection" onClick={(e) => { e.stopPropagation(); onDeleteEdge(ed) }}
              className="absolute flex h-4 w-4 items-center justify-center rounded-full border border-orange-300 bg-white text-orange-600 opacity-60 hover:opacity-100 dark:bg-neutral-900" style={{ left: (a.x + b.x) / 2 - 8, top: (a.y + b.y) / 2 - 8 }}>
              <X className="h-3 w-3" />
            </button>
          )
        })}
        {graph.nodes.map((node) => {
          const meta = NODE_META[node.type] || { label: node.type, color: '#64748b' }
          const hs = handlesOf(node)
          const sel = node.id === selectedId
          const armed = !!connecting
          return (
            <div key={node.id} role="button" tabIndex={0} aria-label={`${meta.label} step`}
              onMouseDown={(e) => onDown(e, node)}
              onClick={(e) => { e.stopPropagation(); if (connecting && node.type !== 'start') onConnect(node.id); else onSelect(node.id) }}
              onKeyDown={(e) => { if (e.key === 'Enter') onSelect(node.id) }}
              className={`absolute select-none rounded-xl border bg-white shadow-sm dark:bg-neutral-900 ${sel ? 'ring-2 ring-orange-400' : ''} ${bad.has(node.id) ? 'border-red-400' : 'border-gray-200 dark:border-neutral-700'} ${armed && node.type !== 'start' ? 'cursor-crosshair outline outline-1 outline-dashed outline-orange-400' : 'cursor-grab'}`}
              style={{ left: node.position?.x || 0, top: node.position?.y || 0, width: W }}>
              {node.type !== 'start' && <span data-pt={`in:${node.id}`} className="absolute -top-1.5 left-1/2 h-3 w-3 -translate-x-1/2 rounded-full border-2 border-white bg-gray-400" />}
              <div className="flex items-center gap-2 rounded-t-xl px-3 py-1.5 text-xs font-semibold text-white" style={{ background: meta.color }}>
                <span>{meta.label}</span>
                {bad.has(node.id) && <span className="ml-auto rounded bg-white/90 px-1 text-[10px] text-red-600">needs attention</span>}
              </div>
              <div className="px-3 py-2 text-xs text-gray-600 dark:text-neutral-300">
                <div className="line-clamp-2 min-h-[2rem] break-words">{summary(node)}</div>
              </div>
              {hs.length > 0 && (
                <div className="flex flex-wrap items-center justify-center gap-1.5 border-t border-gray-100 px-2 py-1.5 dark:border-neutral-800" data-nodrag>
                  {hs.map((h) => {
                    const used = graph.edges.some((ed) => ed.source === node.id && (ed.sourceHandle || 'out') === h.id)
                    const on = connecting && connecting.source === node.id && connecting.handle === h.id
                    return (
                      <button key={h.id} data-pt={`${node.id}:${h.id}`} disabled={readOnly} onClick={(e) => { e.stopPropagation(); onConnectStart(node.id, h.id) }} title={`Connect ${h.label || 'next step'}`}
                        className={`max-w-[100px] truncate rounded-full border px-2 py-0.5 text-[11px] ${on ? 'border-orange-500 bg-orange-500 text-white' : used ? 'border-orange-300 bg-orange-50 text-orange-700 dark:bg-orange-950 dark:text-orange-300' : 'border-gray-300 bg-white text-gray-600 hover:border-orange-400 dark:border-neutral-700 dark:bg-neutral-800 dark:text-neutral-300'}`}>
                        {h.label || '●'}
                      </button>
                    )
                  })}
                </div>
              )}
            </div>
          )
        })}
      </div>
    </div>
  )
}

function summary(node) {
  const c = node.config || {}
  switch (node.type) {
    case 'start': return 'The chat begins here'
    case 'message': case 'end': return c.text || '(empty)'
    case 'buttons': return c.text || '(empty)'
    case 'question': return `${c.text || '(empty)'}${c.variable ? ` → ${c.variable}` : ''}`
    case 'condition': return `${(c.branches || []).length} branch(es)`
    case 'api_call': return `${c.method || 'GET'} ${c.url || '(no address)'}`
    case 'assign': return c.userId ? 'Specific agent' : 'Least busy agent'
    case 'create_lead_deal': return c.createDeal === false ? 'Lead' : 'Lead and deal'
    case 'delay': return `Wait ${c.duration || '?'} ${c.unit || ''}`
    default: return ''
  }
}
