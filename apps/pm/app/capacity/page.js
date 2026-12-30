'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import { ChevronLeft, ChevronRight, Users } from 'lucide-react'
import { Button, Card, EmptyState, InlineNotice, SegmentedControl, Select, TableSkeleton } from '@webfudge/ui'
import PMPageHeader from '../../components/PMPageHeader'
import PlannerGrid from '../../components/capacity/PlannerGrid'
import NeedsPlanning from '../../components/capacity/NeedsPlanning'
import { AddTaskModal, PersonModal, TaskPlanModal } from '../../components/capacity/CapacityModals'
import { addDays, dayLabel, dueDayInWeek, mondayOf, weekName } from '../../components/capacity/capacityUtils'
import strapiClient from '../../lib/strapiClient'

const isOver = (row) => row.cells.some((c) => c.state === 'over')
const hasRoom = (row) => !isOver(row) && row.cells.some((c) => c.state === 'ok')

export default function CapacityPage() {
  const [weekStart, setWeekStart] = useState(() => mondayOf())
  const [weeks, setWeeks] = useState(4)
  const [departmentId, setDepartmentId] = useState('')
  const [jobRole, setJobRole] = useState('')
  const [show, setShow] = useState('all')
  const [plan, setPlan] = useState(null)
  const [manager, setManager] = useState(false)
  const [departments, setDepartments] = useState([])
  const [error, setError] = useState('')
  const [done, setDone] = useState(null) // { text, undo? }
  const [drag, setDrag] = useState(null) // { task, userId, weekStart }
  const [dialog, setDialog] = useState(null) // { type: 'task' | 'add' | 'person', ... }

  const load = useCallback(async () => {
    try {
      const res = await strapiClient.get('/capacity', {
        weekStart,
        weeks,
        ...(departmentId ? { departmentId } : {}),
        ...(jobRole ? { jobRole } : {}),
      })
      setPlan(res?.data || null)
      setManager(Boolean(res?.meta?.manager))
    } catch (e) {
      setError(e?.message || 'Could not load capacity')
    }
  }, [weekStart, weeks, departmentId, jobRole])

  useEffect(() => {
    setError('')
    load()
  }, [load])

  useEffect(() => {
    if (!manager) return
    strapiClient
      .get('/departments')
      .then((r) => setDepartments(Array.isArray(r?.data) ? r.data : []))
      .catch(() => {})
  }, [manager])

  useEffect(() => {
    if (!done) return undefined
    const timer = setTimeout(() => setDone(null), 8000)
    return () => clearTimeout(timer)
  }, [done])

  const run = async (fn, message) => {
    setError('')
    setDone(null)
    try {
      await fn()
      setDone(message)
      setDialog(null)
    } catch (e) {
      setError(e?.message || 'Could not save')
      setDialog(null)
    }
    await load()
  }

  /** Save task changes and offer to put the old values back. */
  const patchTask = (task, before, data, text) => {
    const undoData = Object.fromEntries(Object.keys(data).map((k) => [k, before[k] ?? null]))
    return run(() => strapiClient.put(`/tasks/${task.id}`, { data }), {
      text,
      undo: () =>
        run(() => strapiClient.put(`/tasks/${task.id}`, { data: undoData }), { text: `Undone. "${task.name}" is back as it was.` }),
    })
  }

  const planTask = ({ task, userId, weekStart: from }, next) => {
    const before = { assignee: userId, scheduledDate: task.scheduledDate, estimatedHours: task.estimatedHours }
    const data = {}
    const parts = []
    if (next.userId !== userId) {
      data.assignee = next.userId
      parts.push(`to ${plan.rows.find((r) => r.userId === next.userId)?.name || 'someone else'}`)
    }
    if (next.weekStart && next.weekStart !== from) {
      data.scheduledDate = dueDayInWeek(task, from, next.weekStart)
      parts.push(`due ${dayLabel(data.scheduledDate, { weekday: 'short', day: 'numeric', month: 'short' })}`)
    }
    if (next.estimatedHours !== undefined && next.estimatedHours !== task.estimatedHours) {
      data.estimatedHours = next.estimatedHours
      parts.push(next.estimatedHours == null ? 'estimate removed' : `${next.estimatedHours}h`)
    }
    if (!parts.length) {
      setDialog(null)
      return undefined
    }
    return patchTask(
      task,
      before,
      data,
      `${data.assignee || data.scheduledDate ? 'Moved' : 'Updated'} "${task.name}" (${parts.join(', ')}).`
    )
  }

  const rows = plan?.rows || []
  const counts = useMemo(() => ({ all: rows.length, over: rows.filter(isOver).length, room: rows.filter(hasRoom).length }), [rows])
  const visible = useMemo(() => (show === 'over' ? rows.filter(isOver) : show === 'room' ? rows.filter(hasRoom) : rows), [rows, show])
  const undated = useMemo(() => rows.flatMap((row) => row.noDate.map((task) => ({ task, row }))), [rows])
  const unestimated = useMemo(
    () =>
      rows.flatMap((row) =>
        row.cells.flatMap((c) => c.tasks.filter((t) => t.estimatedHours == null).map((task) => ({ task, row, weekStart: c.weekStart })))
      ),
    [rows]
  )
  const tray = undated.length + unestimated.length > 0
  const atThisWeek = weekStart === mondayOf()

  return (
    <div className="space-y-4 p-4 md:p-6">
      <PMPageHeader
        title="Capacity"
        subtitle="See who has room, who is overbooked, and move work between them."
        showBack={false}
        hideBreadcrumb
      />

      <Card className="rounded-card !p-3 shadow-card">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-3">
          <div className="flex items-center gap-1">
            <Button
              variant="ghost"
              size="sm"
              className="!h-9 !w-9 !p-0"
              onClick={() => setWeekStart((w) => addDays(w, -7))}
              aria-label="Previous week"
            >
              <ChevronLeft className="h-4 w-4" />
            </Button>
            <Button
              variant="ghost"
              size="sm"
              className="!h-9 !w-9 !p-0"
              onClick={() => setWeekStart((w) => addDays(w, 7))}
              aria-label="Next week"
            >
              <ChevronRight className="h-4 w-4" />
            </Button>
            <span className="ml-1 whitespace-nowrap text-sm font-semibold tabular-nums text-ink">
              {dayLabel(weekStart)} – {dayLabel(addDays(weekStart, weeks * 7 - 1), { day: 'numeric', month: 'short', year: 'numeric' })}
            </span>
            {!atThisWeek ? (
              <Button variant="muted" size="sm" rounded="pill" className="ml-2" onClick={() => setWeekStart(mondayOf())}>
                This week
              </Button>
            ) : null}
          </div>
          {manager ? (
            <SegmentedControl
              size="sm"
              aria-label="Show people"
              value={show}
              onChange={setShow}
              pillClassName="bg-ink"
              options={[
                { value: 'all', label: 'Everyone', count: counts.all },
                { value: 'over', label: 'Overbooked', count: counts.over },
                { value: 'room', label: 'Has room', count: counts.room },
              ]}
            />
          ) : null}
          <div className="flex flex-wrap items-center gap-2 lg:ml-auto">
            {manager && departments.length ? (
              <Select
                containerClassName="w-40"
                aria-label="Team"
                value={departmentId}
                onChange={setDepartmentId}
                placeholder="All teams"
                options={departments.map((d) => ({ value: String(d.id), label: d.name }))}
              />
            ) : null}
            {manager && plan?.jobRoles?.length ? (
              <Select
                containerClassName="w-40"
                aria-label="Role"
                value={jobRole}
                onChange={setJobRole}
                placeholder="All roles"
                options={plan.jobRoles.map((r) => ({ value: r, label: r }))}
              />
            ) : null}
            <Select
              containerClassName="w-32"
              aria-label="Weeks shown"
              value={String(weeks)}
              onChange={(v) => setWeeks(Number(v))}
              allowEmpty={false}
              options={[2, 4, 6, 8].map((n) => ({ value: String(n), label: `${n} weeks` }))}
            />
          </div>
        </div>
      </Card>

      {error ? (
        <InlineNotice tone="error">
          <span className="flex flex-wrap items-center justify-between gap-2">
            {error}
            {!plan ? (
              <Button
                size="sm"
                variant="ghost"
                onClick={() => {
                  setError('')
                  load()
                }}
              >
                Try again
              </Button>
            ) : null}
          </span>
        </InlineNotice>
      ) : null}
      {done ? (
        <div className="fixed bottom-6 left-4 right-24 z-40 sm:right-4 mx-auto w-fit max-w-lg">
          <InlineNotice tone="success" className="shadow-lg">
            <span className="flex items-center gap-4">
              {done.text}
              {done.undo ? (
                <button type="button" className="shrink-0 font-semibold underline-offset-2 hover:underline" onClick={done.undo}>
                  Undo
                </button>
              ) : null}
            </span>
          </InlineNotice>
        </div>
      ) : null}

      {!plan ? (
        error ? null : (
          <TableSkeleton card rows={5} columns={weeks + 1} label="Loading capacity" />
        )
      ) : (
        <div className={tray ? 'grid gap-4 xl:grid-cols-[minmax(0,1fr)_17rem] xl:items-start' : ''}>
          <PlannerGrid
            rows={visible}
            weekStarts={plan.weekStarts}
            manager={manager}
            drag={drag}
            setDrag={setDrag}
            onDropTask={(from, row, cell) => {
              setDrag(null)
              planTask(from, { userId: row.userId, weekStart: cell.weekStart })
            }}
            onOpenTask={(target) => setDialog({ type: 'task', target })}
            onAdd={(target) => setDialog({ type: 'add', target })}
            onEditPerson={(row) => setDialog({ type: 'person', row })}
            empty={
              <EmptyState
                icon={Users}
                title={show === 'over' ? 'Nobody is overbooked' : 'Nobody to show'}
                description={show === 'all' ? 'Try another team or role.' : 'Everyone else is hidden by this filter.'}
                action={
                  <Button
                    variant="outline"
                    rounded="pill"
                    onClick={() => {
                      setShow('all')
                      setDepartmentId('')
                      setJobRole('')
                    }}
                  >
                    Show everyone
                  </Button>
                }
              />
            }
          />
          {tray ? (
            <NeedsPlanning
              undated={undated}
              unestimated={unestimated}
              manager={manager}
              drag={drag}
              setDrag={setDrag}
              onOpenTask={(target) => setDialog({ type: 'task', target })}
              onEstimate={(task, h) => patchTask(task, task, { estimatedHours: h }, `"${task.name}" estimated at ${h}h.`)}
            />
          ) : null}
        </div>
      )}

      {dialog?.type === 'task' ? (
        <TaskPlanModal
          target={dialog.target}
          people={rows}
          weekStarts={plan.weekStarts}
          manager={manager}
          onClose={() => setDialog(null)}
          onSave={(next) => planTask(dialog.target, next)}
        />
      ) : null}
      {dialog?.type === 'add' ? (
        <AddTaskModal
          target={dialog.target}
          onClose={() => setDialog(null)}
          onSave={({ name, estimatedHours }) => {
            const { row, cell } = dialog.target
            return run(
              () =>
                strapiClient.post('/tasks', {
                  data: {
                    name,
                    estimatedHours,
                    assignee: row.userId,
                    scheduledDate: dueDayInWeek({}, null, cell.weekStart),
                    status: 'SCHEDULED',
                  },
                }),
              { text: `Added "${name}" for ${row.name}, ${weekName(cell.weekStart).toLowerCase()}.` }
            )
          }}
        />
      ) : null}
      {dialog?.type === 'person' ? (
        <PersonModal
          row={dialog.row}
          onClose={() => setDialog(null)}
          onSave={(data) =>
            run(() => strapiClient.put(`/capacity/members/${dialog.row.userId}`, { data }), {
              text: `Saved ${dialog.row.name}: ${data.weeklyCapacityHours}h a week.`,
            })
          }
        />
      ) : null}
    </div>
  )
}
