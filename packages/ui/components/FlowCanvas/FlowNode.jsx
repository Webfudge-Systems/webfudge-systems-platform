'use client'

import { memo, useCallback } from 'react'
import { clsx } from 'clsx'
import { AlertCircle, Check, Clock, Copy, Plus, Trash2, X } from 'lucide-react'
import { StepTile } from './StepTile'
import { handleX, widthOf } from './geometry'

const RESULT = {
  ok: { icon: Check, cls: 'bg-sage text-sage-ink' },
  wait: { icon: Clock, cls: 'bg-sky-soft text-sky-ink' },
  fail: { icon: X, cls: 'bg-rose-soft text-rose-ink' },
}
const LABEL = { yes: 'bg-sage text-sage-ink', no: 'bg-canvas-2 text-ink-2' }

/** Small word on a line ("Yes", "No", the text of a button). */
export function LineLabel({ label, tone, className, style }) {
  return (
    <span style={style} className={clsx('pointer-events-none max-w-[84px] truncate rounded-pill px-2 py-0.5 text-[11px] font-medium', LABEL[tone] || 'bg-white text-ink-2 shadow-card ring-1 ring-line', className)}>
      {label}
    </span>
  )
}

/** Tinted line under a step: what a test did there, or what still needs filling in. */
function Strip({ node }) {
  const r = node.result && RESULT[node.result.status]
  const Icon = r ? r.icon : AlertCircle
  const text = r ? node.result.text : node.problem
  if (!text) return null
  return (
    <p className={clsx('fudge-fade flex items-start gap-1.5 px-3.5 py-2 text-xs leading-4', r ? r.cls : 'bg-sand-soft text-sand-ink')}>
      <Icon className="mt-px h-3.5 w-3.5 shrink-0" aria-hidden />
      <span className="line-clamp-2 min-w-0 break-words">{text}</span>
    </p>
  )
}

function FlowNodeView({ node, x, y, selected, dragging, target, faded, openHandles, readOnly, measure, onPointerDown, onHandleDown, onSelect, onDuplicate, onRemove, onHover }) {
  const w = widthOf(node)
  const handles = node.handles || []
  const isCondition = node.kind === 'condition'
  const isStart = node.kind === 'start'
  const strip = Boolean(node.problem || node.result)
  const box = useCallback((el) => measure(node.id, el), [measure, node.id])

  return (
    <div
      data-flow-node={node.id}
      style={{ width: w, transform: `translate3d(${x}px, ${y}px, 0)`, zIndex: dragging ? 30 : selected ? 20 : 10 }}
      className={clsx('group/node absolute left-0 top-0 select-none transition-opacity', faded && 'opacity-40')}
      onPointerEnter={() => onHover(node.id)}
      onPointerLeave={() => onHover(null)}
    >
      <div
        ref={box}
        role="button"
        tabIndex={0}
        aria-pressed={selected}
        aria-label={`${node.title}${node.problem ? `. ${node.problem}` : ''}`}
        onPointerDown={(e) => onPointerDown(e, node.id)}
        onKeyDown={(e) => {
          if (e.target === e.currentTarget && (e.key === 'Enter' || e.key === ' ')) {
            e.preventDefault()
            onSelect(node.id)
          }
        }}
        className={clsx(
          'fudge-pop relative overflow-hidden border shadow-card transition-[box-shadow,border-color] duration-200 focus:outline-none focus-visible:ring-2 focus-visible:ring-accent/60',
          isCondition && !strip ? 'rounded-[28px]' : 'rounded-card',
          isCondition ? 'bg-sand-soft' : 'bg-white',
          node.placeholder && 'border-dashed',
          selected ? 'border-accent ring-2 ring-accent/20' : target ? 'border-accent ring-4 ring-accent/15' : isCondition ? 'border-sand-ink/15 hover:border-sand-ink/40' : 'border-line hover:border-ink-3/70',
          dragging ? 'cursor-grabbing shadow-[0_12px_32px_-12px_rgba(21,20,15,0.25)]' : readOnly ? 'cursor-pointer' : 'cursor-grab'
        )}
      >
        <div className="flex items-center gap-3 px-3.5 py-3">
          <StepTile icon={node.icon} tint={node.tint} className={isCondition ? 'bg-white/70' : undefined} />
          <div className="min-w-0 flex-1">
            {node.eyebrow ? <p className="truncate text-[11px] leading-4 text-ink-2">{node.eyebrow}</p> : null}
            <p className="truncate text-[13px] font-semibold leading-5 text-ink">{node.title}</p>
          </div>
        </div>
        {node.body ? <div className={clsx('px-3.5 pb-3', isCondition && '-mt-1')}><p className="line-clamp-2 break-words text-xs leading-[1.45] text-ink-2">{node.body}</p></div> : null}
        <Strip node={node} />
      </div>

      {!isStart ? <span aria-hidden className={clsx('absolute -top-[5px] h-2.5 w-2.5 -translate-x-1/2 rounded-full border-2 bg-white transition-colors', target ? 'border-accent' : 'border-ink-3')} style={{ left: w / 2 }} /> : null}

      {!readOnly && !node.placeholder && (onDuplicate || onRemove) ? (
        <div
          data-flow-ui
          className={clsx('absolute -top-3.5 right-3 flex items-center rounded-pill bg-white p-0.5 shadow-card ring-1 ring-line transition-opacity duration-150 focus-within:opacity-100 group-hover/node:opacity-100', selected ? 'opacity-100' : 'opacity-0')}
        >
          {onDuplicate && !isStart ? (
            <button type="button" title="Duplicate step" aria-label="Duplicate step" onClick={() => onDuplicate(node.id)} className="grid h-6 w-6 place-items-center rounded-full text-ink-2 hover:bg-canvas hover:text-ink">
              <Copy className="h-3 w-3" />
            </button>
          ) : null}
          {onRemove ? (
            <button type="button" title="Delete step" aria-label="Delete step" onClick={() => onRemove(node.id)} className="grid h-6 w-6 place-items-center rounded-full text-ink-2 hover:bg-rose-soft hover:text-rose-ink">
              <Trash2 className="h-3 w-3" />
            </button>
          ) : null}
        </div>
      ) : null}

      {handles.map((h, i) => {
        const open = openHandles.includes(h.id) && !node.placeholder
        return (
          <div key={h.id} data-flow-ui className="absolute top-full" style={{ left: handleX(i, handles.length, w) }}>
            <button
              type="button"
              data-no-press
              tabIndex={-1}
              disabled={readOnly || node.placeholder}
              aria-label={`Drag to connect${h.label ? ` ${h.label}` : ''}`}
              onPointerDown={(e) => onHandleDown(e, node.id, h.id)}
              className="group/dot absolute -left-3.5 -top-3.5 z-10 grid h-7 w-7 touch-none cursor-crosshair place-items-center rounded-full disabled:cursor-default"
            >
              <span className="h-2.5 w-2.5 rounded-full border-2 border-ink-3 bg-white transition-[scale,border-color] duration-150 group-enabled/dot:group-hover/dot:scale-150 group-enabled/dot:group-hover/dot:border-accent" />
            </button>
            {open && !readOnly ? (
              <div className="fudge-fade absolute left-0 top-1 flex -translate-x-1/2 flex-col items-center" data-flow-stub={`${node.id}|${h.id}`}>
                {h.label ? (<><span className="h-2.5 w-px bg-ink-3/60" /><LineLabel label={h.label} tone={h.tone} /></>) : null}
                <span className={clsx('w-px bg-ink-3/60', h.label ? 'h-2.5' : 'h-6')} />
                <button
                  type="button"
                  aria-label={`Add the next step${h.label ? ` for ${h.label}` : ''}`}
                  title="Add the next step"
                  onPointerDown={(e) => onHandleDown(e, node.id, h.id)}
                  onKeyDown={(e) => {
                    if (e.key !== 'Enter' && e.key !== ' ') return
                    e.preventDefault()
                    onHandleDown(e, node.id, h.id, true)
                  }}
                  className="grid h-6 w-6 touch-none place-items-center rounded-full bg-white text-ink-2 shadow-card ring-1 ring-line transition-colors hover:bg-accent hover:text-white hover:ring-accent"
                >
                  <Plus className="h-3.5 w-3.5" />
                </button>
              </div>
            ) : null}
          </div>
        )
      })}
    </div>
  )
}

export const FlowNode = memo(FlowNodeView)
