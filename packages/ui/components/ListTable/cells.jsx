'use client'

import { Avatar } from '../Avatar'
import { MoreMenu } from '../Billing/parts'

/** First column of a list: who or what, and a quiet line under it. `initial` is for a row about someone who is not its title; `wide` lets long titles use the whole column. */
export function NameCell({ title, subtitle, badge, initial = title, wide }) {
  return (
    <div className={`flex min-w-0 items-center gap-3 ${wide ? '' : 'max-w-[22rem]'}`}>
      <Avatar size="sm" fallback={String(initial || '?').charAt(0).toUpperCase()} alt="" className="shrink-0" />
      <div className="min-w-0">
        <p className="flex items-center gap-2 text-sm font-semibold text-ink"><span className="truncate">{title}</span>{badge}</p>
        {subtitle ? <p className="truncate text-xs text-ink-2">{subtitle}</p> : null}
      </div>
    </div>
  )
}

/** Plain text and money cells, so every list lines up the same way. */
export const TextCell = ({ children }) => <span className="whitespace-nowrap text-sm text-ink-2">{children}</span>
export const MoneyCell = ({ children, strong = true }) => <span className={`whitespace-nowrap text-sm tabular-nums ${strong ? 'font-semibold text-ink' : 'text-ink-2'}`}>{children}</span>

/** The "…" menu of a row; opening it does not open the row. */
export function RowMenu({ items, label }) {
  return (
    // The shared button has an outline that is too heavy when it repeats on every row.
    <span className="flex justify-end [&>button]:!border-transparent [&>button]:!bg-transparent" onClick={(e) => e.stopPropagation()}>
      <MoreMenu items={items} label={label} />
    </span>
  )
}

/** The narrow last column of a list: `items(row)` gives the "…" menu, or nothing when there is nothing to do. */
export const menuColumn = (items, name = (row) => row.name) => ({
  key: 'actions',
  label: '',
  width: 72,
  render: (_, row) => {
    const list = (items(row) || []).filter(Boolean)
    return list.length ? <RowMenu items={list} label={`Actions for ${name(row)}`} /> : null
  },
})
