'use client'

import { useEffect, useState } from 'react'
import { Badge, Button, ListSkeleton, ProgressBar } from '@webfudge/ui'
import strapiClient from '../../lib/strapiClient'
import { DisclosureRow, LoadError } from '../shared'
import { STATE, amount, monthLabel, usedText } from './retainerUi'

/** The last six months, newest first. */
function History({ retainer }) {
  const [months, setMonths] = useState(null)
  const [error, setError] = useState('')
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    let live = true
    setError('')
    strapiClient
      .get(`/retainers/${retainer.id}/history`, { months: 6 })
      .then((r) => live && setMonths((r?.data?.months || []).slice().reverse()))
      .catch((e) => live && setError(e?.message || 'Could not load earlier months'))
    return () => {
      live = false
    }
    // `retainer` is a new object after each reload, so an edit refreshes the months too.
  }, [retainer, attempt])

  if (error) return <LoadError message={error} onRetry={() => setAttempt((n) => n + 1)} />
  if (!months) return <ListSkeleton rows={3} avatar={false} />
  if (!months.length) return <p className="py-2 text-sm text-ink-2">Nothing to show before this retainer starts.</p>
  return (
    <ul className="divide-y divide-line border-y border-line">
      {months.map((m) => (
        <li key={m.month} className="flex flex-wrap items-center gap-x-4 gap-y-1 py-2.5 text-sm">
          <span className="w-20 text-ink-2">{monthLabel(m.month, { month: 'short', year: 'numeric' })}</span>
          <ProgressBar value={m.pct} label={false} size="sm" tone={STATE[m.state].tone} className="min-w-0 flex-1" aria-label={`${monthLabel(m.month)} usage`} />
          <span className="w-36 text-right tabular-nums text-ink-2">{usedText(m, retainer.unit)}</span>
          <span className="w-12 text-right font-semibold tabular-nums text-ink">{m.pct}%</span>
        </li>
      ))}
    </ul>
  )
}

function Fact({ label, children }) {
  return (
    <div>
      <dt className="text-xs text-ink-2">{label}</dt>
      <dd className="mt-0.5 text-sm font-medium text-ink">{children}</dd>
    </div>
  )
}

/** One retainer: how much of the month is used, opening to its terms and earlier months. */
export default function RetainerRow({ retainer: r, open, onToggle, canEdit, onEdit, onDelete }) {
  const s = r.status
  const state = s ? STATE[s.state] : null
  const where = [r.client?.name, r.project?.name].filter(Boolean).join(' · ')

  return (
    <DisclosureRow
      open={open}
      onToggle={onToggle}
      title={
        <span className="min-w-0">
          <span className="block break-words text-sm font-semibold text-ink">{r.name}</span>
          {where ? <span className="mt-0.5 block text-xs text-ink-2">{where}</span> : null}
        </span>
      }
      aside={
        s ? (
          <>
            <span className="w-full sm:w-64">
              <span className="mb-1.5 flex justify-between gap-3 text-xs tabular-nums text-ink-2">
                <span>{usedText(s, r.unit)}</span>
                <span className={s.remaining < 0 ? 'text-rose-ink' : ''}>
                  {s.remaining < 0 ? `${amount(Math.abs(s.remaining), r.unit)} over` : `${s.remaining} left`}
                </span>
              </span>
              <ProgressBar value={s.pct} label={false} size="sm" tone={state.tone} aria-label={`${r.name} used this month`} />
            </span>
            <span className="w-12 sm:text-right text-base font-semibold tabular-nums text-ink">{s.pct}%</span>
            <span className="flex w-28">
              <Badge size="sm" variant={state.variant} className="whitespace-nowrap">
                {state.label}
              </Badge>
            </span>
          </>
        ) : (
          <span className="flex w-28">
            <Badge size="sm" className="whitespace-nowrap">
              {r.active ? 'Not this month' : 'Paused'}
            </Badge>
          </span>
        )
      }
    >
      <dl className="mb-4 grid grid-cols-2 gap-x-6 gap-y-3 sm:grid-cols-3 lg:grid-cols-5">
        <Fact label="Each month">{amount(r.monthlyAllowance, r.unit)}</Fact>
        <Fact label={`Unused ${r.unit}`}>{r.rollover === 'carry_forward' ? 'Move to the next month' : 'Expire'}</Fact>
        {s?.carried ? <Fact label="Moved from last month">{amount(s.carried, r.unit)}</Fact> : null}
        {s && r.unit === 'hours' ? <Fact label="Approved in timesheets">{amount(s.approved, r.unit)}</Fact> : null}
        <Fact label="Account manager">{r.accountManager?.name || 'Nobody'}</Fact>
      </dl>
      <h3 className="mb-2 text-xs font-medium text-ink-2">Last 6 months</h3>
      <History retainer={r} />
      {canEdit ? (
        <div className="mt-3 flex justify-end gap-1">
          <Button variant="ghost" size="sm" rounded="pill" aria-label={`Delete ${r.name}`} onClick={onDelete}>
            Delete
          </Button>
          <Button variant="secondary" size="sm" rounded="pill" aria-label={`Edit ${r.name}`} onClick={onEdit}>
            Edit retainer
          </Button>
        </div>
      ) : null}
    </DisclosureRow>
  )
}
