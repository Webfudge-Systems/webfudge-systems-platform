'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { ClipboardList, Copy, Download, Lock, Plus, Send } from 'lucide-react'
import { useAuth } from '@webfudge/auth'
import { Badge, Button, Card, EmptyState, InlineNotice, Modal, Select, Spinner, TableSkeleton } from '@webfudge/ui'
import WeekNav from '../WeekNav'
import { addDays, dayLabel, hours as planHours, weekRange, ymd } from '../capacity/capacityUtils'
import strapiClient from '../../lib/strapiClient'
import taskService from '../../lib/api/taskService'
import timesheetService, { downloadCsv } from '../../lib/api/timesheetService'
import TimeGrid, { WeekSummary, cellId } from './TimeGrid'
import { STATUS, buildRows, fmtH, isWeekend, parseHours, rowInfo, sum } from './timesheetUtils'

const TRAY_LIMIT = 6

/** Tasks due this week that are not on the sheet yet: one click starts a row. */
function PlannedTasks({ tasks, onAdd }) {
  const [all, setAll] = useState(false)
  const shown = all ? tasks : tasks.slice(0, TRAY_LIMIT)
  return (
    <Card className="rounded-card shadow-card xl:sticky xl:top-4 xl:max-h-[calc(100vh-2rem)] xl:overflow-y-auto">
      <h2 className="text-base font-semibold text-ink">
        Planned for you <span className="font-normal tabular-nums text-ink-2">{tasks.length}</span>
      </h2>
      <p className="mb-3 text-xs text-ink-2">Due this week or overdue. Click one to log time on it.</p>
      <ul className="space-y-2">
        {shown.map((t) => (
          <li key={t.id}>
            <button
              type="button"
              onClick={() => onAdd({ taskId: t.id, name: t.name, project: t.project?.name || '' })}
              className="group flex w-full items-center gap-2 rounded-ctl px-2.5 py-2 text-left outline-none ring-1 ring-line transition-shadow hover:shadow-md focus-visible:ring-2 focus-visible:ring-accent/40"
            >
              <span className="min-w-0 flex-1">
                <span className="line-clamp-2 text-[13px] font-medium leading-snug text-ink">{t.name}</span>
                <span className="mt-0.5 block truncate text-xs text-ink-2">
                  {[t.project?.name, t.estimatedHours == null ? null : `${planHours(t.estimatedHours)} planned`].filter(Boolean).join(' · ') ||
                    `Due ${dayLabel(t.scheduledDate)}`}
                </span>
              </span>
              <Plus className="h-4 w-4 shrink-0 text-ink-3 transition-colors group-hover:text-ink" aria-hidden />
            </button>
          </li>
        ))}
      </ul>
      {tasks.length > TRAY_LIMIT ? (
        <Button variant="ghost" size="sm" rounded="pill" className="mt-2" onClick={() => setAll((v) => !v)}>
          {all ? 'Show less' : `${tasks.length - TRAY_LIMIT} more`}
        </Button>
      ) : null}
    </Card>
  )
}

function SubmitModal({ weekStart, rows, days, target, dailyTarget, onClose, onSubmit }) {
  const [saving, setSaving] = useState(false)
  const total = sum(rows.map((r) => r.total))
  const billable = sum(rows.filter((r) => r.billable !== false).map((r) => r.total))
  const empty = dailyTarget ? days.filter((d) => !isWeekend(d) && !rows.some((r) => r.hours[d])) : []
  return (
    <Modal isOpen onClose={onClose} size="md" title="Submit this week?" description={weekRange(weekStart)}>
      <div className="space-y-4">
        <p className="text-sm text-ink">
          <span className="font-semibold tabular-nums">{fmtH(total)}</span>
          {target ? ` of ${fmtH(target)}` : ''} logged, {fmtH(billable)} billable. You cannot change it after this unless your manager sends it back.
        </p>
        {empty.length ? (
          <Modal.Callout tone="warning">Nothing logged on {empty.map((d) => dayLabel(d, { weekday: 'long' })).join(', ')}.</Modal.Callout>
        ) : null}
        <Modal.Footer>
          <Button type="button" variant="outline" rounded="pill" onClick={onClose}>
            Keep editing
          </Button>
          <Button
            rounded="pill"
            loading={saving}
            onClick={async () => {
              setSaving(true)
              await onSubmit()
              setSaving(false)
            }}
          >
            Submit week
          </Button>
        </Modal.Footer>
      </div>
    </Modal>
  )
}

export default function WeekTab({ initialWeek }) {
  const { user } = useAuth()
  const [weekStart, setWeekStart] = useState(initialWeek)
  const [week, setWeek] = useState(null)
  const [list, setList] = useState([]) // rows on the sheet, in the order they were added
  const [mine, setMine] = useState(null) // my capacity row: weekly hours and planned tasks
  const [tasks, setTasks] = useState([])
  const [drafts, setDrafts] = useState({})
  const [bad, setBad] = useState({})
  const [saving, setSaving] = useState(0)
  const [saved, setSaved] = useState(false)
  const [error, setError] = useState('')
  const [note, setNote] = useState('')
  const [copying, setCopying] = useState(false)
  const [confirm, setConfirm] = useState(false)
  const draftsRef = useRef({})
  const queue = useRef(Promise.resolve())
  const shownWeek = useRef(weekStart)
  const focusNext = useRef(null)

  const clearEdits = () => {
    draftsRef.current = {}
    setDrafts({})
    setBad({})
  }

  const load = useCallback(async () => {
    setError('')
    try {
      const data = await timesheetService.getWeek(weekStart)
      if (shownWeek.current !== weekStart) return
      setWeek(data)
      setList((prev) => buildRows(prev, data.entries).map(rowInfo))
    } catch (e) {
      if (shownWeek.current === weekStart) setError(e?.message || 'Could not load the timesheet')
    }
  }, [weekStart])

  useEffect(() => {
    shownWeek.current = weekStart
    setWeek(null)
    setMine(null)
    setList([])
    setSaved(false)
    setNote('')
    clearEdits()
    load()
    // Optional extras: without it the page still works, only without a target and suggestions.
    strapiClient
      .get('/capacity', { weekStart, weeks: 1 })
      .then((r) => {
        const people = r?.data?.rows || []
        if (shownWeek.current === weekStart) setMine(people.find((p) => String(p.userId) === String(user?.id)) || null)
      })
      .catch(() => {})
  }, [load, weekStart, user?.id])

  useEffect(() => {
    taskService
      .getAllTasks({ pageSize: 100, sort: 'updatedAt:desc' })
      .then((r) =>
        setTasks(
          (r?.data || []).map((t) => ({
            taskId: t.id,
            name: t.name || t.attributes?.name,
            billable: t.billable,
            project: (t.projects || [])[0]?.name || '',
          }))
        )
      )
      .catch(() => {})
  }, [])

  const rows = useMemo(() => (week ? buildRows(list, week.entries) : []), [list, week])

  // A new row is ready to type in: today when it is in this week, else Monday.
  useEffect(() => {
    if (!focusNext.current) return
    document.getElementById(focusNext.current)?.focus()
    focusNext.current = null
  }, [rows])

  const days = week?.days || []
  const status = week?.sheet?.status || 'draft'
  const canEdit = Boolean(week?.canEdit)
  const total = sum(rows.map((r) => r.total))
  const target = mine?.cells?.[0]?.capacity || 0
  const dailyTarget = mine?.capacity ? mine.capacity / 5 : 0
  const planned = canEdit ? (mine?.cells?.[0]?.tasks || []).filter((t) => !rows.some((r) => r.taskId === t.id)) : []

  const setDraft = (key, text) => {
    const next = { ...draftsRef.current }
    if (text === undefined) delete next[key]
    else next[key] = text
    draftsRef.current = next
    setDrafts(next)
    if (bad[key]) setError('')
    setBad(({ [key]: _gone, ...rest }) => rest)
  }

  /** Saves run one after another so a slow reply never overwrites a newer one. */
  const enqueue = (fn, onFail) => {
    const forWeek = weekStart
    setSaving((n) => n + 1)
    queue.current = queue.current.then(async () => {
      try {
        const res = await fn()
        if (shownWeek.current !== forWeek) return
        setWeek((w) => w && { ...w, entries: res.entries, sheet: { ...w.sheet, status: w.sheet.status === 'rejected' ? 'draft' : w.sheet.status } })
        setSaved(true)
      } catch (e) {
        if (shownWeek.current !== forWeek) return
        setError(e?.message || 'Could not save')
        onFail?.()
      } finally {
        setSaving((n) => n - 1)
      }
    })
  }

  const commit = (row, day) => {
    const key = `${row.taskId}|${day}`
    const text = draftsRef.current[key]
    if (text === undefined) return
    const value = parseHours(text)
    if (Number.isNaN(value)) {
      setBad((b) => ({ ...b, [key]: true }))
      setError(`"${text}" is not a time we can read. Try 1.5, 1:30 or 90m, up to 24 hours.`)
      return
    }
    setError('')
    if (value === (row.hours[day] || 0)) return setDraft(key, undefined)
    enqueue(
      async () => {
        const res = await timesheetService.setCell({ date: day, taskId: row.taskId, hours: value, billable: row.billable })
        if (draftsRef.current[key] === text) setDraft(key, undefined)
        return res
      },
      () => setBad((b) => ({ ...b, [key]: true }))
    )
  }

  const toggleBillable = (row) => {
    const billable = row.billable === false
    setList((l) => l.map((t) => (t.taskId === row.taskId ? { ...t, billable } : t)))
    if (row.total) enqueue(() => timesheetService.setRowBillable(weekStart, row.taskId, billable))
  }

  const addRow = (task) => {
    if (!task || rows.some((r) => r.taskId === task.taskId)) return
    const today = ymd(new Date())
    focusNext.current = cellId(task.taskId, days.includes(today) ? today : days[0])
    setNote('')
    setList((l) => [...l, { ...task, billable: task.billable ?? tasks.find((t) => t.taskId === task.taskId)?.billable }])
  }

  const copyLastWeek = async () => {
    setCopying(true)
    setNote('')
    setError('')
    try {
      const last = await timesheetService.getWeek(addDays(weekStart, -7))
      const found = buildRows([], last.entries).filter((r) => !rows.some((x) => x.taskId === r.taskId))
      if (shownWeek.current !== weekStart) return
      if (found.length) setList((l) => [...l, ...found.map(rowInfo)])
      else setNote(last.entries.length ? "Last week's tasks are already here." : 'Nothing was logged last week.')
    } catch (e) {
      setError(e?.message || 'Could not read last week')
    } finally {
      setCopying(false)
    }
  }

  const submit = async () => {
    await queue.current
    if (Object.keys(draftsRef.current).length) {
      setConfirm(false)
      setError('Fix the highlighted hours before submitting.')
      return
    }
    try {
      await timesheetService.submit(weekStart)
      setConfirm(false)
      await load()
    } catch (e) {
      setConfirm(false)
      setError(e?.message || 'Could not submit')
    }
  }

  const exportWeek = () =>
    downloadCsv(`timesheet_${weekStart}.csv`, rows, [
      { label: 'Task', key: 'name' },
      { label: 'Project', key: 'project' },
      { label: 'Billable', get: (r) => (r.billable === false ? 'No' : 'Yes') },
      ...days.map((d) => ({ label: d, get: (r) => r.hours[d] || '' })),
      { label: 'Total', key: 'total' },
    ])

  const addSelect = (
    <Select
      containerClassName="w-full max-w-xs text-left"
      aria-label="Add a task"
      value=""
      onChange={(id) => addRow(tasks.find((t) => String(t.taskId) === String(id)))}
      searchable
      searchPlaceholder="Search tasks"
      placeholder="Add a task"
      options={tasks
        .filter((t) => !rows.some((r) => r.taskId === t.taskId))
        .map((t) => ({ value: String(t.taskId), label: `${t.name}${t.project ? ` · ${t.project}` : ''}` }))}
    />
  )
  const copyButton = (
    <Button variant="muted" rounded="pill" onClick={copyLastWeek} loading={copying}>
      <Copy className="mr-1.5 h-4 w-4" aria-hidden />
      Copy last week&apos;s tasks
    </Button>
  )

  return (
    <div className="space-y-4">
      <Card className="rounded-card !p-3 shadow-card">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-3">
          <WeekNav weekStart={weekStart} onChange={setWeekStart} />
          {week ? (
            <Badge variant={STATUS[status].variant} className="gap-1.5">
              {status === 'approved' || status === 'submitted' ? <Lock className="h-3 w-3" aria-hidden /> : null}
              {STATUS[status].label}
            </Badge>
          ) : null}
          <span className="text-xs text-ink-2" role="status">
            {saving ? (
              <span className="flex items-center gap-1.5">
                <Spinner /> Saving
              </span>
            ) : saved && !Object.keys(drafts).length ? (
              'All changes saved'
            ) : null}
          </span>
          <div className="flex flex-wrap items-center gap-2 sm:ml-auto">
            <Button variant="ghost" rounded="pill" onClick={exportWeek} disabled={!total}>
              <Download className="mr-1.5 h-4 w-4" aria-hidden />
              Export CSV
            </Button>
            {canEdit ? (
              <Button rounded="pill" onClick={() => setConfirm(true)} disabled={!total} title={total ? undefined : 'Log some hours first'}>
                <Send className="mr-1.5 h-4 w-4" aria-hidden />
                Submit week
              </Button>
            ) : null}
          </div>
        </div>
      </Card>

      {status === 'rejected' && week?.sheet?.decisionNote ? (
        <InlineNotice tone="warning">
          Sent back by {week.sheet.decidedBy?.name || 'your manager'}: {week.sheet.decisionNote}
        </InlineNotice>
      ) : null}
      {error ? (
        <InlineNotice tone="error">
          <span className="flex flex-wrap items-center justify-between gap-2">
            {error}
            {!week ? (
              <Button size="sm" variant="ghost" onClick={load}>
                Try again
              </Button>
            ) : null}
          </span>
        </InlineNotice>
      ) : null}
      {note ? <InlineNotice>{note}</InlineNotice> : null}

      {!week ? (
        error ? null : (
          <TableSkeleton card rows={5} columns={7} label="Loading timesheet" />
        )
      ) : (
        <div className={planned.length ? 'grid grid-cols-1 gap-4 xl:grid-cols-[minmax(0,1fr)_17rem] xl:items-start' : ''}>
          <Card className="overflow-hidden rounded-card !p-0 shadow-card">
            <WeekSummary rows={rows} target={target} />
            <TimeGrid
              rows={rows}
              days={days}
              dailyTarget={dailyTarget}
              edit={
                canEdit
                  ? {
                      drafts,
                      bad,
                      onDraft: setDraft,
                      onCommit: commit,
                      onBillable: toggleBillable,
                      onRemove: (row) => setList((l) => l.filter((t) => t.taskId !== row.taskId)),
                    }
                  : null
              }
              footer={
                canEdit ? (
                  <div className="flex flex-wrap items-center gap-2 px-2 pb-2 pt-3">
                    {addSelect}
                    {copyButton}
                    <p className="ml-auto text-xs text-ink-2">Type 1.5, 1:30 or 90m</p>
                  </div>
                ) : null
              }
              empty={
                <EmptyState
                  icon={ClipboardList}
                  title="No time logged this week"
                  description={canEdit ? 'Pick a task to start, or bring back the ones from last week.' : null}
                  action={canEdit ? <div className="flex flex-wrap items-center justify-center gap-2">{addSelect}{copyButton}</div> : null}
                />
              }
            />
          </Card>
          {planned.length ? <PlannedTasks tasks={planned} onAdd={addRow} /> : null}
        </div>
      )}

      {confirm ? (
        <SubmitModal
          weekStart={weekStart}
          rows={rows}
          days={days}
          target={target}
          dailyTarget={dailyTarget}
          onClose={() => setConfirm(false)}
          onSubmit={submit}
        />
      ) : null}
    </div>
  )
}
