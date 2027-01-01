'use client'

import { useMemo, useState } from 'react'
import { billingToday, plusDays } from '../Billing/billing'

const TONES = ['bg-canvas-2', 'bg-accent/25', 'bg-accent/45', 'bg-accent/70', 'bg-accent']
const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']
const dayName = (day) => new Date(`${day}T00:00:00`).toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short' })

/**
 * Every day as a dot, darker when more happened: weeks run left to right, Monday to Sunday top to bottom.
 * @param {Record<string, number>} daily - { 'YYYY-MM-DD': number }
 * @param {(n: number) => string} format - "3 tasks"
 */
export function HeatGrid({ daily, to = billingToday(), weeks = 22, format = String, label }) {
  const [hover, setHover] = useState(null)
  const { columns, max } = useMemo(() => {
    const weekday = (new Date(`${to}T00:00:00Z`).getUTCDay() + 6) % 7
    const start = plusDays(to, -weekday - (weeks - 1) * 7)
    const cols = Array.from({ length: weeks }, (_, w) => WEEKDAYS.map((_d, d) => plusDays(start, w * 7 + d)))
    return { columns: cols, max: Math.max(1, ...cols.flat().map((day) => daily[day] || 0)) }
  }, [daily, to, weeks])
  const tone = (n) => TONES[n ? Math.max(1, Math.ceil((n / max) * 4)) : 0]
  return (
    <div>
      <div role="img" aria-label={`${label}. ${Object.entries(daily).filter(([day]) => day >= columns[0][0] && day <= to).sort().map(([day, n]) => `${dayName(day)}: ${format(n)}`).join('. ') || 'Nothing yet'}`} className="grid gap-[3px]" style={{ gridTemplateColumns: `1.75rem repeat(${weeks}, minmax(0, 1fr))` }} onPointerLeave={() => setHover(null)}>
        <span />
        {columns.map((col, i) => {
          const month = col[0].slice(0, 7)
          const first = i === 0 ? columns[1]?.[0].slice(0, 7) === month && columns[2]?.[0].slice(0, 7) === month : columns[i - 1][0].slice(0, 7) !== month
          return <span key={col[0]} className="h-5 overflow-visible whitespace-nowrap text-[11px] leading-4 text-ink-3">{first ? new Date(`${col[0]}T00:00:00`).toLocaleDateString('en-IN', { month: 'short' }) : ''}</span>
        })}
        {WEEKDAYS.map((name, d) => [
          <span key={name} className="self-center text-[11px] leading-none text-ink-3">{d % 2 ? '' : name}</span>,
          ...columns.map((col) => (
            <span key={col[d]} className="grid aspect-square place-items-center" onPointerEnter={() => setHover(col[d] <= to ? col[d] : null)}>
              {col[d] <= to ? <i className={`block h-full max-h-4 w-full max-w-4 rounded-full transition-shadow ${tone(daily[col[d]] || 0)} ${hover === col[d] ? 'ring-2 ring-ink ring-offset-1' : ''}`} /> : null}
            </span>
          )),
        ])}
      </div>
      <div className="mt-4 flex items-center justify-between gap-3 text-xs text-ink-2">
        <span role="status">{hover ? <><span className="font-semibold text-ink">{format(daily[hover] || 0)}</span> on {dayName(hover)}</> : 'Point at a day to see it'}</span>
        <span className="flex shrink-0 items-center gap-1" aria-hidden>Less{TONES.map((t) => <i key={t} className={`h-2.5 w-2.5 rounded-full ${t}`} />)}More</span>
      </div>
    </div>
  )
}
