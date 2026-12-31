'use client'

import { useMemo, useState } from 'react'
import { clsx } from 'clsx'
import { ChevronDown, Search } from 'lucide-react'
import { Input } from '../Input'
import { StepTile } from './StepTile'

export const FLOW_STEP_MIME = 'application/x-fudge-step'

/**
 * Searchable list of steps in groups that open and close. Used as the left palette (drag or click)
 * and inside the "+" picker on a line.
 *
 * groups: [{ id, label, folded, items: [{ id, title, description, icon, tint, disabled, note }] }]
 */
export function FlowStepList({ groups = [], onPick, draggable = false, autoFocus = false, searchPlaceholder = 'Search steps', className }) {
  const [query, setQuery] = useState('')
  const [closed, setClosed] = useState({})
  const q = query.trim().toLowerCase()
  const shown = useMemo(
    () => groups
      .map((g) => ({ ...g, items: g.items.filter((i) => !q || `${i.title} ${i.description || ''} ${g.label}`.toLowerCase().includes(q)) }))
      .filter((g) => g.items.length),
    [groups, q]
  )
  const first = shown[0]?.items.find((i) => !i.disabled)

  return (
    <div className={clsx('flex min-h-0 flex-col', className)}>
      <div className="p-3 pb-2">
        <Input
          icon={Search}
          value={query}
          autoFocus={autoFocus}
          aria-label={searchPlaceholder}
          placeholder={searchPlaceholder}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && q && first) onPick?.(first)
          }}
        />
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto px-2 pb-3 [&::-webkit-scrollbar]:w-1.5 [&::-webkit-scrollbar-thumb]:rounded-full [&::-webkit-scrollbar-thumb]:bg-canvas-2">
        {shown.map((g) => {
          const open = q || !(closed[g.id] ?? g.folded)
          return (
            <section key={g.id} className="mt-1">
              <button
                type="button"
                data-no-press
                aria-expanded={Boolean(open)}
                onClick={() => setClosed((c) => ({ ...c, [g.id]: !(c[g.id] ?? g.folded) }))}
                className="flex w-full items-center justify-between rounded-ctl px-2 py-1.5 text-left text-xs font-medium text-ink-2 hover:text-ink"
              >
                {g.label}
                <ChevronDown className={clsx('h-3.5 w-3.5 text-ink-3 transition-transform', !open && '-rotate-90')} aria-hidden />
              </button>
              {open ? (
                <ul className="fudge-fade">
                  {g.items.map((item) => (
                    <li key={item.id}>
                      <button
                        type="button"
                        disabled={item.disabled}
                        draggable={draggable && !item.disabled}
                        onDragStart={(e) => {
                          e.dataTransfer.setData(FLOW_STEP_MIME, item.id)
                          e.dataTransfer.effectAllowed = 'copy'
                        }}
                        onClick={() => onPick?.(item)}
                        className={clsx(
                          'group flex w-full items-center gap-2.5 rounded-ctl px-2 py-1.5 text-left transition-colors hover:bg-canvas focus-visible:bg-canvas focus-visible:outline-none disabled:opacity-50 disabled:hover:bg-transparent',
                          draggable && !item.disabled && 'cursor-grab active:cursor-grabbing'
                        )}
                      >
                        <StepTile icon={item.icon} tint={item.tint} size="sm" />
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-[13px] font-medium text-ink">{item.title}</span>
                          <span className="block truncate text-xs text-ink-2" title={item.note || item.description}>{item.note || item.description}</span>
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
              ) : null}
            </section>
          )
        })}
        {!shown.length ? <p className="px-3 py-8 text-center text-sm text-ink-2">No step matches “{query}”.</p> : null}
      </div>
    </div>
  )
}

export default FlowStepList
