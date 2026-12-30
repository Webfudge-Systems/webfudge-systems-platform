'use client'

import { useState } from 'react'
import { clsx } from 'clsx'
import { Pencil, Plus } from 'lucide-react'
import { Avatar, Button, Card } from '@webfudge/ui'
import LoadBar from './LoadBar'
import { dayLabel, hours, loadState, mondayOf, weekName, weekRange } from './capacityUtils'

const MAX_TASKS = 3

export function TaskChip({ task, draggable, dragging, onOpen, onDragStart, onDragEnd, meta }) {
  return (
    <button
      type="button"
      draggable={draggable}
      onDragStart={(e) => {
        e.dataTransfer.effectAllowed = 'move'
        e.dataTransfer.setData('text/plain', task.name)
        onDragStart?.()
      }}
      onDragEnd={onDragEnd}
      onClick={onOpen}
      title={[task.name, task.project?.name].filter(Boolean).join(' · ')}
      className={clsx(
        'block w-full rounded-ctl bg-white px-2.5 py-2 text-left shadow-card outline-none transition-shadow hover:shadow-md focus-visible:ring-2 focus-visible:ring-accent/40',
        draggable && 'cursor-grab active:cursor-grabbing',
        dragging && 'opacity-40'
      )}
    >
      <span className="line-clamp-2 text-[13px] font-medium leading-snug text-ink">{task.name}</span>
      <span className="mt-1 flex items-center justify-between gap-2">
        <span className={clsx('min-w-0 truncate text-xs', task.overdue ? 'text-rose-ink' : 'text-ink-2')}>{meta}</span>
        <span
          className={clsx(
            'shrink-0 rounded-full px-1.5 py-0.5 text-xs font-medium tabular-nums',
            task.estimatedHours == null ? 'bg-sand-soft text-sand-ink' : 'bg-canvas text-ink-2'
          )}
        >
          {task.estimatedHours == null ? 'No estimate' : hours(task.estimatedHours)}
        </span>
      </span>
    </button>
  )
}

const taskMeta = (t) =>
  t.overdue
    ? `Overdue, ${dayLabel(t.scheduledDate)}`
    : [dayLabel(t.scheduledDate, { weekday: 'short' }), t.project?.name].filter(Boolean).join(' · ')

/** What the week looks like in words: the answer people scan for. */
function roomLabel(allocated, capacity, daysOff) {
  if (capacity <= 0 && allocated <= 0) return { text: daysOff ? 'Away' : 'Not working', tone: 'text-ink-3' }
  if (allocated > capacity) return { text: `${hours(allocated - capacity)} over`, tone: 'font-medium text-rose-ink' }
  if (allocated === capacity) return { text: 'Full', tone: 'font-medium text-sand-ink' }
  return { text: `${hours(capacity - allocated)} free`, tone: 'text-ink-2' }
}

function WeekCell({ row, cell, manager, drag, setDrag, onDropTask, onOpenTask, onAdd, expanded, onExpand }) {
  const [hover, setHover] = useState(false)
  const isSource = drag && drag.userId === row.userId && drag.weekStart === cell.weekStart
  const preview = hover && drag && !isSource
  // While a task hovers here, show the week as it would be after the drop.
  const allocated = cell.allocated + (preview ? drag.task.estimatedHours || 0 : 0)
  const state = loadState(allocated, cell.capacity)
  const room = roomLabel(allocated, cell.capacity, cell.daysOff)
  const shown = expanded ? cell.tasks : cell.tasks.slice(0, MAX_TASKS)
  const hidden = cell.tasks.length - shown.length

  return (
    <td
      className={clsx(
        'group/cell h-px rounded-ctl p-2.5 align-top transition-colors',
        state === 'over' ? 'bg-rose-soft/60' : 'bg-canvas',
        preview && 'outline-dashed outline-2 -outline-offset-2 outline-accent'
      )}
      onDragOver={(e) => {
        if (!drag) return
        e.preventDefault()
        setHover(true)
      }}
      onDragLeave={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget)) setHover(false)
      }}
      onDrop={(e) => {
        e.preventDefault()
        setHover(false)
        if (drag && !isSource) onDropTask(drag, row, cell)
      }}
      aria-label={`${row.name}, ${weekRange(cell.weekStart)}: ${hours(cell.allocated)} of ${hours(cell.capacity)} booked`}
    >
      <div className="flex min-h-[5.5rem] flex-col">
        <div className="mb-1.5 flex items-baseline justify-between gap-2 text-xs tabular-nums">
          <span className="text-sm font-semibold text-ink">{allocated ? hours(allocated) : ''}</span>
          <span className={room.tone}>{room.text}</span>
        </div>
        <LoadBar allocated={allocated} capacity={cell.capacity} />
        {cell.daysOff ? (
          <p className="mt-1.5 text-xs text-sky-ink">
            {cell.daysOff} {cell.daysOff === 1 ? 'day' : 'days'} off
          </p>
        ) : null}
        <div className="mt-2 space-y-1.5">
          {shown.map((t) => (
            <TaskChip
              key={t.id}
              task={t}
              meta={taskMeta(t)}
              draggable={manager}
              dragging={drag?.task.id === t.id}
              onOpen={() => onOpenTask({ task: t, userId: row.userId, weekStart: cell.weekStart })}
              onDragStart={() => setDrag({ task: t, userId: row.userId, weekStart: cell.weekStart })}
              onDragEnd={() => setDrag(null)}
            />
          ))}
        </div>
        <div className="mt-auto flex items-center justify-between pt-1.5">
          {hidden > 0 || (expanded && cell.tasks.length > MAX_TASKS) ? (
            <button type="button" onClick={onExpand} className="rounded-full px-1.5 py-0.5 text-xs font-medium text-ink-2 hover:text-ink">
              {hidden > 0 ? `${hidden} more` : 'Show less'}
            </button>
          ) : (
            <span />
          )}
          {manager && !drag ? (
            <button
              type="button"
              onClick={() => onAdd({ row, cell })}
              aria-label={`Add task for ${row.name}, ${weekRange(cell.weekStart)}`}
              className="grid h-6 w-6 place-items-center rounded-full text-ink-3 transition-colors hover:bg-white hover:text-ink focus-visible:bg-white focus-visible:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/40"
            >
              <Plus className="h-4 w-4" aria-hidden />
            </button>
          ) : null}
        </div>
      </div>
    </td>
  )
}

/** People down, weeks across. Drag a task between cells, or click it. */
export default function PlannerGrid({ rows, weekStarts, manager, drag, setDrag, onDropTask, onOpenTask, onAdd, onEditPerson, empty }) {
  const [expanded, setExpanded] = useState(null)
  const thisWeek = mondayOf()
  const totals = weekStarts.map((_, i) =>
    rows.reduce((t, r) => ({ allocated: t.allocated + r.cells[i].allocated, capacity: t.capacity + r.cells[i].capacity }), {
      allocated: 0,
      capacity: 0,
    })
  )

  return (
    <Card className="overflow-hidden rounded-card !p-0 shadow-card">
      <div className="overflow-x-auto p-3">
        <table
          className="w-full table-fixed border-separate border-spacing-1.5"
          style={{ minWidth: `${12 + weekStarts.length * 10.5}rem` }}
        >
          <colgroup>
            <col className="w-48" />
            {weekStarts.map((ws) => (
              <col key={ws} />
            ))}
          </colgroup>
          <thead>
            <tr className="text-left align-bottom">
              <th scope="col" className="sticky left-0 z-10 bg-white px-2 pb-2 text-xs font-medium text-ink-2">
                {rows.length} {rows.length === 1 ? 'person' : 'people'}
              </th>
              {weekStarts.map((ws, i) => {
                const name = weekName(ws)
                const range = weekRange(ws)
                return (
                  <th key={ws} scope="col" className="px-2.5 pb-2 font-normal">
                    <span className="flex items-center gap-1.5 text-sm font-semibold text-ink">
                      {ws === thisWeek ? <span className="h-1.5 w-1.5 rounded-full bg-accent" aria-hidden /> : null}
                      {name}
                      {name === range ? null : <span className="truncate font-normal text-ink-2">{dayLabel(ws)}</span>}
                    </span>
                    <span className="mb-1.5 mt-0.5 block truncate text-xs tabular-nums text-ink-2" title={range}>
                      {hours(totals[i].allocated)} of {hours(totals[i].capacity)}
                    </span>
                    <LoadBar allocated={totals[i].allocated} capacity={totals[i].capacity} />
                  </th>
                )
              })}
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => {
              return (
                <tr key={row.userId}>
                  <th scope="row" className="sticky left-0 z-10 bg-white px-2 py-2.5 text-left align-top font-normal">
                    <div className="flex items-start gap-2.5">
                      <Avatar alt={row.name} />
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-semibold text-ink">{row.name}</p>
                        <p className="truncate text-xs text-ink-2">{row.jobRole || row.orgRole || 'No role'}</p>
                        <p className="text-xs tabular-nums text-ink-2">{hours(row.capacity)} a week</p>
                      </div>
                      {manager ? (
                        <Button
                          variant="ghost"
                          size="sm"
                          className="!h-7 !w-7 shrink-0 !p-0 !text-ink-3 hover:!text-ink"
                          onClick={() => onEditPerson(row)}
                          aria-label={`Edit hours and role for ${row.name}`}
                          title="Edit hours and role"
                        >
                          <Pencil className="h-3.5 w-3.5" aria-hidden />
                        </Button>
                      ) : null}
                    </div>
                  </th>
                  {row.cells.map((cell) => {
                    const key = `${row.userId}|${cell.weekStart}`
                    return (
                      <WeekCell
                        key={key}
                        row={row}
                        cell={cell}
                        manager={manager}
                        drag={drag}
                        setDrag={setDrag}
                        onDropTask={onDropTask}
                        onOpenTask={onOpenTask}
                        onAdd={onAdd}
                        expanded={expanded === key}
                        onExpand={() => setExpanded((k) => (k === key ? null : key))}
                      />
                    )
                  })}
                </tr>
              )
            })}
          </tbody>
        </table>
        {!rows.length ? empty : null}
      </div>
    </Card>
  )
}
