'use client'

import { useState } from 'react'

/**
 * Side-by-side share blocks: percent on top, filled block with a value tag, name below.
 * The largest (or hovered) column carries the orange accent.
 *
 * @param {{ key: string, label: string, value: number }[]} items
 * @param {(v:number)=>string} [formatValue]
 */
export default function ShareColumns({ items = [], formatValue = (v) => String(v), className = '' }) {
  const [hover, setHover] = useState(null)
  const total = items.reduce((sum, item) => sum + item.value, 0)
  const max = Math.max(1, ...items.map((item) => item.value))
  const peak = items.find((item) => item.value === max)?.key
  const active = hover ?? peak

  return (
    <ul className={`flex items-end gap-2 ${className}`} onMouseLeave={() => setHover(null)}>
      {items.map((item) => {
        const on = item.key === active
        const pct = total > 0 ? Math.round((item.value / total) * 100) : 0
        const height = Math.max((item.value / max) * 100, 18)
        return (
          <li key={item.key} className="min-w-0 flex-1" onMouseEnter={() => setHover(item.key)} title={item.label}>
            <p className={`mb-1.5 text-xs tabular-nums ${on ? 'font-semibold text-ink' : 'text-ink-3'}`}>{pct}%</p>
            <div className="flex h-28 items-end rounded-ctl bg-canvas">
              <div
                className={`fudge-grow-y flex w-full items-start rounded-ctl p-1.5 transition-colors duration-200 ${
                  on ? 'bg-accent' : 'bg-canvas-2'
                }`}
                style={{ height: `${height}%` }}
              >
                <span
                  className={`rounded-pill px-1.5 text-[11px] font-semibold leading-4 tabular-nums text-white ${
                    on ? 'bg-ink' : 'bg-ink-2'
                  }`}
                >
                  {formatValue(item.value)}
                </span>
              </div>
            </div>
            <p className={`mt-1.5 truncate text-xs ${on ? 'font-medium text-ink' : 'text-ink-3'}`}>{item.label}</p>
          </li>
        )
      })}
    </ul>
  )
}
