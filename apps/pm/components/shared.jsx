'use client'

import { useId, useState } from 'react'
import { ChevronRight } from 'lucide-react'
import { Badge, Button, InlineNotice } from '@webfudge/ui'

/** Small pieces shared by the Work list pages (Goals, Retainers, Weekly updates, Portfolio). */

export const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`
export const userName = (u) => (u ? u.name || [u.firstName, u.lastName].filter(Boolean).join(' ') || u.username || u.email : '')
export const userOptions = (users) => users.map((u) => ({ value: u.id, label: userName(u) }))
export const dayMonth = (d) =>
  d ? new Date(String(d).length > 10 ? d : `${d}T00:00:00`).toLocaleDateString(undefined, { day: 'numeric', month: 'short' }) : ''

export const HEALTH = {
  on_track: { label: 'On track', variant: 'success', tone: 'success' },
  at_risk: { label: 'At risk', variant: 'warning', tone: 'warning' },
  off_track: { label: 'Off track', variant: 'danger', tone: 'danger' },
}

export function HealthBadge({ value }) {
  const h = HEALTH[value] || HEALTH.on_track
  return (
    <Badge size="sm" variant={h.variant} className="shrink-0 whitespace-nowrap">
      {h.label}
    </Badge>
  )
}

/** A page that could not load: what went wrong and a way to try again. */
export function LoadError({ message, onRetry }) {
  if (!message) return null
  return (
    <InlineNotice tone="error">
      <span className="flex flex-wrap items-center justify-between gap-2">
        {message}
        <Button size="sm" variant="ghost" onClick={onRetry}>
          Try again
        </Button>
      </span>
    </InlineNotice>
  )
}

/**
 * One line of a list that opens to its details. `title` and `aside` make the line, `children` the details.
 * Details stay mounted once opened, so closing a row never loses what was typed in it.
 */
export function DisclosureRow({ open, onToggle, title, aside, children, panelClassName = 'sm:pl-14 sm:pr-6' }) {
  const panelId = useId()
  const [seen, setSeen] = useState(open)
  if (open && !seen) setSeen(true)
  return (
    <li>
      {/* Raw button: the whole line opens and closes the row. */}
      <button
        type="button"
        onClick={onToggle}
        aria-expanded={open}
        aria-controls={panelId}
        className="flex w-full flex-wrap items-center gap-x-4 gap-y-3 px-4 py-4 text-left outline-none transition-colors hover:bg-canvas/60 focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-accent/40 sm:px-6"
      >
        <span className="flex min-w-0 flex-1 basis-60 items-center gap-3">
          <ChevronRight className={`h-4 w-4 shrink-0 text-ink-3 transition-transform ${open ? 'rotate-90' : ''}`} aria-hidden />
          {title}
        </span>
        {aside}
      </button>
      {seen ? (
        <div id={panelId} hidden={!open} className={`fudge-rise px-4 pb-5 pt-1 ${panelClassName}`}>
          {children}
        </div>
      ) : null}
    </li>
  )
}
