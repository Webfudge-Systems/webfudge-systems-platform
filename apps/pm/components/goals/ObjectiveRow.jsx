'use client'

import { useId } from 'react'
import { ChevronRight, Lock, Pencil, Plus, Trash2 } from 'lucide-react'
import { Avatar, Badge, Button } from '@webfudge/ui'
import { GoalProgress, HealthBadge, krValueText, plural, relativeTime } from './goalUi'

const dayMonth = (d) => new Date(`${d}T00:00:00`).toLocaleDateString(undefined, { day: 'numeric', month: 'short' })

function IconButton({ label, icon: Icon, ...props }) {
  return (
    <Button variant="ghost" size="sm" rounded="pill" className="!p-2" aria-label={label} title={label} {...props}>
      <Icon className="h-4 w-4" aria-hidden />
    </Button>
  )
}

function KeyResult({ kr, canEdit, onAction }) {
  const ready = kr.tasks !== undefined // links arrive with the objective's detail
  return (
    <li className="flex flex-wrap items-center gap-x-4 gap-y-2 py-3">
      <div className="min-w-0 flex-1 basis-56">
        <p className="text-sm font-medium text-ink">{kr.title}</p>
        <p className="mt-0.5 text-xs text-ink-2">
          {[krValueText(kr), kr.owner?.name, kr.lastCheckInAt ? `updated ${relativeTime(kr.lastCheckInAt)}` : null].filter(Boolean).join(' · ')}
        </p>
      </div>
      <GoalProgress value={kr.progress} health={kr.confidence} className="w-28" label={kr.title} />
      <span className="w-10 text-right text-sm font-semibold tabular-nums text-ink">{Math.round(kr.progress)}%</span>
      <span className="w-[4.5rem]">
        <HealthBadge value={kr.confidence} />
      </span>
      <div className="flex items-center gap-1">
        <Button variant="secondary" size="sm" rounded="pill" aria-label={`${kr.canCheckIn ? 'Update' : 'View'} ${kr.title}`} onClick={() => onAction('checkin', kr)}>
          {kr.canCheckIn ? 'Update' : 'View'}
        </Button>
        {canEdit ? (
          <>
            <IconButton label={`Edit ${kr.title}`} icon={Pencil} disabled={!ready} onClick={() => onAction('edit-kr', kr)} />
            <IconButton label={`Delete ${kr.title}`} icon={Trash2} onClick={() => onAction('delete-kr', kr)} />
          </>
        ) : null}
      </div>
    </li>
  )
}

/** One objective: a scannable line that opens to its key results. */
export default function ObjectiveRow({ objective: o, open, onToggle, onAction }) {
  const panelId = useId()
  const krs = o.keyResults || []
  const meta = [o.periodLabel, o.endDate ? `ends ${dayMonth(o.endDate)}` : null, krs.length ? plural(krs.length, 'key result') : null].filter(Boolean).join(' · ')

  return (
    <li>
      {/* Raw button: the whole line opens and closes the objective. */}
      <button
        type="button"
        onClick={onToggle}
        aria-expanded={open}
        aria-controls={panelId}
        className="flex w-full flex-wrap items-center gap-x-4 gap-y-3 px-4 py-4 text-left outline-none transition-colors hover:bg-canvas/60 focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-accent/40 sm:px-6"
      >
        <span className="flex min-w-0 flex-1 basis-60 items-center gap-3">
          <ChevronRight className={`h-4 w-4 shrink-0 text-ink-3 transition-transform ${open ? 'rotate-90' : ''}`} aria-hidden />
          <Avatar alt={o.owner?.name || 'No owner'} title={o.owner?.name || 'No owner'} />
          <span className="min-w-0">
            <span className="flex items-center gap-1.5 text-sm font-semibold text-ink">
              <span className="min-w-0 break-words">{o.title}</span>
              {o.visibility === 'private' ? <Lock className="h-3.5 w-3.5 shrink-0 text-ink-3" aria-label="Private" /> : null}
            </span>
            {meta ? <span className="mt-0.5 block text-xs text-ink-2">{meta}</span> : null}
          </span>
        </span>
        <GoalProgress value={o.progress} health={o.health} size="md" className="min-w-0 flex-1 sm:w-48 sm:flex-none" label={o.title} />
        <span className="w-12 text-right text-base font-semibold tabular-nums text-ink">{Math.round(o.progress)}%</span>
        <span className="w-24">
          {o.status !== 'active' ? (
            <Badge size="sm" variant={o.status === 'completed' ? 'info' : 'default'}>
              {o.status === 'completed' ? 'Completed' : 'Archived'}
            </Badge>
          ) : krs.length ? (
            <HealthBadge value={o.health} />
          ) : (
            <Badge size="sm">Not started</Badge>
          )}
        </span>
      </button>
      {open ? (
        <div id={panelId} className="fudge-rise px-4 pb-4 pt-1 sm:pl-24 sm:pr-6">
          {o.description ? <p className="mb-3 text-sm text-ink-2">{o.description}</p> : null}
          {krs.length ? (
            <ul className="divide-y divide-line border-y border-line">
              {krs.map((kr) => (
                <KeyResult key={kr.id} kr={kr} canEdit={o.canEdit} onAction={onAction} />
              ))}
            </ul>
          ) : (
            <p className="py-2 text-sm text-ink-2">No key results yet. Two to five numbers that show you got there work well.</p>
          )}
          {o.canEdit ? (
            <div className="mt-3 flex items-center gap-1">
              <Button variant="secondary" size="sm" rounded="pill" onClick={() => onAction('add-kr')}>
                <Plus className="mr-1.5 h-4 w-4" aria-hidden />
                Add key result
              </Button>
              <span className="ml-auto" />
              <Button variant="ghost" size="sm" rounded="pill" aria-label={`Edit ${o.title}`} onClick={() => onAction('edit')}>
                Edit objective
              </Button>
              <Button variant="ghost" size="sm" rounded="pill" aria-label={`Delete ${o.title}`} onClick={() => onAction('delete')}>
                Delete
              </Button>
            </div>
          ) : null}
        </div>
      ) : null}
    </li>
  )
}
