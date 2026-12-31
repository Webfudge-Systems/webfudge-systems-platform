'use client'

import { clsx } from 'clsx'
import { X } from 'lucide-react'
import { Badge, Button, Input } from '@webfudge/ui'
import LoadBar from '../capacity/LoadBar'
import { dayLabel, ymd } from '../capacity/capacityUtils'
import { fmtH, isWeekend, sum } from './timesheetUtils'

export const LOGGED = 'bg-sage-ink/60'
export const cellId = (taskId, day) => `ts-${taskId}-${day}`

/** Hours logged against the target for the week, and how much of it is billable. */
export function WeekSummary({ rows, target }) {
  const total = sum(rows.map((r) => r.total))
  const billable = sum(rows.filter((r) => r.billable !== false).map((r) => r.total))
  return (
    <div className="flex flex-wrap items-end justify-between gap-x-8 gap-y-3 px-[26px] pb-1 pt-5">
      <div className="w-full max-w-sm">
        <p className="mb-2 flex items-baseline gap-2 tabular-nums">
          <span className="text-2xl font-semibold tracking-tight text-ink">{fmtH(total)}</span>
          <span className="text-sm text-ink-2">{target ? `logged of ${fmtH(target)}` : 'logged'}</span>
        </p>
        {target ? <LoadBar allocated={total} capacity={target} fill={LOGGED} /> : null}
      </div>
      <p className="flex gap-4 text-sm tabular-nums text-ink-2">
        <span>
          <span className="font-semibold text-ink">{fmtH(billable)}</span> billable
        </span>
        <span>
          <span className="font-semibold text-ink">{fmtH(total - billable)}</span> non-billable
        </span>
      </p>
    </div>
  )
}

function HoursCell({ row, day, edit, onMove }) {
  const saved = row.hours[day] || 0
  const tint = saved ? (row.billable === false ? 'bg-canvas-2' : 'bg-sage') : isWeekend(day) ? 'bg-canvas/50' : 'bg-canvas'
  if (!edit) {
    return (
      <td className={clsx('h-11 rounded-ctl text-center text-sm tabular-nums', tint, saved ? 'font-semibold text-ink' : 'text-ink-3')}>
        {saved ? fmtH(saved) : ''}
      </td>
    )
  }
  const key = `${row.taskId}|${day}`
  const draft = edit.drafts[key]
  const bad = edit.bad[key]
  return (
    <td className="p-0">
      <Input
        id={cellId(row.taskId, day)}
        className={clsx(
          'h-11 border-transparent px-1 text-center text-sm tabular-nums hover:border-line hover:bg-white focus:bg-white',
          bad ? 'border-rose-ink/60 bg-rose-soft' : tint,
          saved && 'font-semibold'
        )}
        autoComplete="off"
        value={draft ?? (saved ? fmtH(saved) : '')}
        aria-label={`${row.name}, ${dayLabel(day, { weekday: 'long', day: 'numeric', month: 'short' })}, hours`}
        aria-invalid={bad || undefined}
        onFocus={(e) => e.currentTarget.select()}
        onChange={(e) => edit.onDraft(key, e.target.value)}
        onBlur={() => edit.onCommit(row, day)}
        onKeyDown={(e) => {
          if (e.key === 'Escape') {
            edit.onDraft(key, undefined)
            e.currentTarget.blur()
          } else if (e.key === 'Enter' || e.key === 'ArrowDown') {
            e.preventDefault()
            onMove(1, e.currentTarget)
          } else if (e.key === 'ArrowUp') {
            e.preventDefault()
            onMove(-1, e.currentTarget)
          }
        }}
      />
    </td>
  )
}

/**
 * Tasks down, days across. Pass `edit` to type hours; without it the grid is read-only.
 * edit: { drafts, bad, onDraft(key, text), onCommit(row, day), onBillable(row), onRemove(row) }
 */
export default function TimeGrid({ rows, days, dailyTarget, edit, footer, empty }) {
  const today = ymd(new Date())

  return (
    <div className="overflow-x-auto p-3">
      <table className="w-full min-w-[50rem] table-fixed border-separate border-spacing-1.5">
        <colgroup>
          <col className="w-56" />
          {days.map((d) => (
            <col key={d} />
          ))}
          <col className="w-20" />
        </colgroup>
        <thead>
          <tr className="text-left align-bottom">
            <th scope="col" className="z-10 bg-white px-2 pb-2 text-xs font-medium text-ink-2 sm:sticky sm:left-0">
              {rows.length} {rows.length === 1 ? 'task' : 'tasks'}
            </th>
            {days.map((d) => {
              const logged = sum(rows.map((r) => r.hours[d]))
              const weekend = isWeekend(d)
              return (
                <th key={d} scope="col" className="px-1.5 pb-2 font-normal" aria-current={d === today ? 'date' : undefined}>
                  <span className="flex items-center gap-1.5 whitespace-nowrap text-sm">
                    {d === today ? <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-accent" aria-hidden /> : null}
                    <span className={weekend ? 'text-ink-2' : 'font-semibold text-ink'}>{dayLabel(d, { weekday: 'short' })}</span>
                    <span className="text-ink-2">{dayLabel(d, { day: 'numeric' })}</span>
                  </span>
                  <span className={clsx('mb-1.5 mt-0.5 block text-xs tabular-nums', logged ? 'font-medium text-ink' : 'text-ink-2')}>
                    {logged || !weekend ? fmtH(logged) : '\u00a0'}
                  </span>
                  <LoadBar
                    allocated={logged}
                    capacity={weekend ? 0 : dailyTarget || 8}
                    fill={LOGGED}
                    className={weekend && !logged ? 'opacity-40' : ''}
                  />
                </th>
              )
            })}
            <th scope="col" className="px-2 pb-2 text-right text-xs font-medium text-ink-2">
              Total
            </th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row, i) => (
            <tr key={row.taskId} className="group/row">
              <th scope="row" className="z-10 bg-white px-2 py-1 text-left font-normal sm:sticky sm:left-0">
                <p className="truncate text-sm font-semibold text-ink" title={row.name}>
                  {row.name}
                </p>
                <div className="mt-0.5 flex items-center gap-2">
                  {edit ? (
                    <button
                      type="button"
                      onClick={() => edit.onBillable(row)}
                      aria-pressed={row.billable !== false}
                      aria-label={`${row.name}: billable`}
                      title={row.billable === false ? 'Mark as billable' : 'Mark as non-billable'}
                      className="shrink-0 rounded-pill outline-none transition-opacity hover:opacity-70 focus-visible:ring-2 focus-visible:ring-accent/40"
                    >
                      <Badge size="sm" variant={row.billable === false ? 'default' : 'success'}>
                        {row.billable === false ? 'Non-billable' : 'Billable'}
                      </Badge>
                    </button>
                  ) : row.billable === false ? (
                    <Badge size="sm">Non-billable</Badge>
                  ) : null}
                  {row.project ? (
                    <span className="min-w-0 truncate text-xs text-ink-2" title={row.project}>
                      {row.project}
                    </span>
                  ) : null}
                </div>
              </th>
              {days.map((d) => (
                <HoursCell
                  key={d}
                  row={row}
                  day={d}
                  edit={edit}
                  onMove={(step, el) => {
                    const next = rows[i + step]
                    const target = next && document.getElementById(cellId(next.taskId, d))
                    if (target) target.focus()
                    else el.blur()
                  }}
                />
              ))}
              <td className="px-2 text-right text-sm font-semibold tabular-nums text-ink">
                {row.total || !edit ? (
                  fmtH(row.total)
                ) : (
                  <Button
                    variant="ghost"
                    size="sm"
                    rounded="pill"
                    className="!h-7 !w-7 !p-0 !text-ink-3 hover:!text-ink"
                    onClick={() => edit.onRemove(row)}
                    aria-label={`Remove ${row.name}`}
                    title="Remove row"
                  >
                    <X className="h-4 w-4" aria-hidden />
                  </Button>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      {rows.length ? footer : empty}
    </div>
  )
}
