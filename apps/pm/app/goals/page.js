'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { Plus, Target } from 'lucide-react'
import { Button, Card, Checkbox, EmptyState, InlineNotice, SegmentedControl, Select, TableSkeleton } from '@webfudge/ui'
import PMPageHeader from '../../components/PMPageHeader'
import CheckInModal from '../../components/goals/CheckInModal'
import DeleteModal from '../../components/goals/DeleteModal'
import KeyResultModal from '../../components/goals/KeyResultModal'
import ObjectiveModal from '../../components/goals/ObjectiveModal'
import ObjectiveRow from '../../components/goals/ObjectiveRow'
import { plural } from '../../components/goals/goalUi'
import goalService from '../../lib/api/goalService'
import strapiClient from '../../lib/strapiClient'

const STATUSES = [
  { value: 'active', label: 'Active' },
  { value: 'completed', label: 'Completed' },
  { value: 'archived', label: 'Archived' },
]

function Summary({ rows }) {
  const measured = rows.filter((r) => r.keyResults?.length)
  const average = rows.length ? Math.round(rows.reduce((a, r) => a + (Number(r.progress) || 0), 0) / rows.length) : 0
  const attention = measured.filter((r) => r.status === 'active' && r.health !== 'on_track').length
  return (
    <p className="border-b border-line px-4 py-3 text-sm text-ink-2 sm:px-6">
      <span className="font-semibold tabular-nums text-ink">{plural(rows.length, 'objective')}</span>, {average}% done on average
      {attention ? <span className="text-sand-ink"> · {attention} {attention === 1 ? 'needs' : 'need'} attention</span> : null}
    </p>
  )
}

export default function GoalsPage() {
  const [rows, setRows] = useState(null) // every status, so the counts are always right
  const [periods, setPeriods] = useState([])
  const [status, setStatus] = useState('active')
  const [period, setPeriod] = useState('')
  const [mine, setMine] = useState(false)
  const [open, setOpen] = useState(() => new Set())
  const [dialog, setDialog] = useState(null) // { kind, objective, kr }
  const [users, setUsers] = useState([])
  const [projects, setProjects] = useState([])
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const latest = useRef(0)

  const load = useCallback(async () => {
    const run = ++latest.current
    setError('')
    try {
      const res = await goalService.listObjectives({ status: 'all', ...(mine ? { mine: '1' } : {}) })
      if (run !== latest.current) return
      setRows(Array.isArray(res?.data) ? res.data : [])
      setPeriods(res?.meta?.periods || [])
    } catch (e) {
      if (run === latest.current) setError(e?.message || 'Could not load goals')
    }
  }, [mine])

  useEffect(() => {
    setOpen(new Set())
    setRows(null)
    load()
  }, [load])

  useEffect(() => {
    strapiClient
      .getOrganizationUsers({ pageSize: 200 })
      .then((r) => setUsers(Array.isArray(r?.data) ? r.data : []))
      .catch(() => {})
    strapiClient
      .get('/projects', { 'pagination[pageSize]': 200, 'fields[0]': 'name', 'fields[1]': 'slug', sort: 'name:asc' })
      .then((r) => setProjects((r?.data || []).map((p) => ({ id: p.id, name: p.name || p.attributes?.name }))))
      .catch(() => {})
  }, [])

  const replace = (next) => next && setRows((list) => (list || []).map((r) => (r.id === next.id ? next : r)))

  // The list has the key results; their linked tasks and projects come with the detail.
  const loadDetail = (id) =>
    goalService
      .getObjective(id)
      .then((r) => replace(r?.data))
      .catch((e) => setError(e?.message || 'Could not load this objective'))

  const show = (id) => {
    setOpen((s) => new Set(s).add(id))
    loadDetail(id)
  }
  const toggle = (id) => {
    if (!open.has(id)) return show(id)
    setOpen((s) => new Set([...s].filter((x) => x !== id)))
  }

  const saved = (next) => {
    const kind = dialog.kind
    setDialog(null)
    setError('')
    setNotice('')
    if (kind === 'new' && next) {
      setStatus('active')
      setPeriod('')
      setOpen((s) => new Set(s).add(next.id))
    } else if (kind === 'edit' && next && next.status !== status) {
      setNotice(`"${next.title}" is now ${next.status}.`)
    }
    replace(next)
    if (kind === 'new' || kind === 'edit') load().then(() => next && open.has(next.id) && loadDetail(next.id))
  }

  const inPeriod = (rows || []).filter((r) => !period || r.periodLabel === period)
  const visible = inPeriod.filter((r) => r.status === status)
  const none = rows && !rows.length && !mine
  const newButton = (
    <Button rounded="pill" onClick={() => setDialog({ kind: 'new' })}>
      <Plus className="mr-1.5 h-4 w-4" aria-hidden />
      New objective
    </Button>
  )
  const current = dialog?.objective ? rows?.find((r) => r.id === dialog.objective.id) || dialog.objective : null
  const currentKr = dialog?.kr ? current?.keyResults?.find((k) => k.id === dialog.kr.id) || dialog.kr : null
  const close = () => setDialog(null)

  return (
    <div className="space-y-4 p-4 md:p-6">
      <PMPageHeader title="Goals" subtitle="What the team is aiming for, and how close you are" showBack={false} hideBreadcrumb />

      {none ? null : (
        <Card className="rounded-card !p-3 shadow-card">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-3">
            <div className="max-w-full overflow-x-auto">
              <SegmentedControl
                size="sm"
                aria-label="Objective status"
                value={status}
                onChange={setStatus}
                pillClassName="bg-ink"
                className="whitespace-nowrap"
                options={STATUSES.map((s) => ({ ...s, count: rows ? inPeriod.filter((r) => r.status === s.value).length : undefined }))}
              />
            </div>
            {periods.length ? (
              <Select
                aria-label="Period"
                containerClassName="w-40"
                value={period}
                onChange={setPeriod}
                placeholder="All periods"
                options={periods.map((p) => ({ value: p, label: p }))}
              />
            ) : null}
            <Checkbox label="Only mine" checked={mine} onChange={setMine} />
            <div className="sm:ml-auto">{newButton}</div>
          </div>
        </Card>
      )}

      {error ? (
        <InlineNotice tone="error">
          <span className="flex flex-wrap items-center justify-between gap-2">
            {error}
            <Button size="sm" variant="ghost" onClick={load}>
              Try again
            </Button>
          </span>
        </InlineNotice>
      ) : null}
      {notice ? <InlineNotice tone="success">{notice}</InlineNotice> : null}

      {!rows ? (
        error ? null : <TableSkeleton card rows={4} columns={4} label="Loading goals" />
      ) : (
        <Card className="overflow-hidden rounded-card !p-0 shadow-card">
          {visible.length ? (
            <>
              <Summary rows={visible} />
              <ul className="divide-y divide-line">
                {visible.map((o) => (
                  <ObjectiveRow
                    key={o.id}
                    objective={o}
                    open={open.has(o.id)}
                    onToggle={() => toggle(o.id)}
                    onAction={(kind, kr) => setDialog({ kind, objective: o, kr })}
                  />
                ))}
              </ul>
            </>
          ) : (
            <EmptyState
              icon={Target}
              title={none ? 'Set your first objective' : `No ${status} objectives${period ? ` in ${period}` : ''}`}
              description={
                none ? 'Add a goal and the numbers that prove it. Link projects or tasks and progress updates as work gets done.' : null
              }
              action={none ? newButton : null}
            />
          )}
        </Card>
      )}

      {dialog?.kind === 'new' ? <ObjectiveModal users={users} onClose={close} onSaved={saved} /> : null}
      {dialog?.kind === 'edit' ? <ObjectiveModal objective={current} users={users} onClose={close} onSaved={saved} /> : null}
      {dialog?.kind === 'add-kr' ? <KeyResultModal objective={current} users={users} projects={projects} onClose={close} onSaved={saved} /> : null}
      {dialog?.kind === 'edit-kr' ? (
        <KeyResultModal objective={current} kr={currentKr} users={users} projects={projects} onClose={close} onSaved={saved} />
      ) : null}
      {dialog?.kind === 'checkin' ? <CheckInModal kr={currentKr} onClose={close} onSaved={saved} /> : null}
      {dialog?.kind === 'delete' ? (
        <DeleteModal
          title="Delete this objective?"
          request={() => goalService.deleteObjective(current.id)}
          onClose={close}
          onDeleted={() => {
            setRows((list) => list.filter((r) => r.id !== current.id))
            close()
          }}
        >
          &ldquo;{current.title}&rdquo; goes away with its key results and all past updates. This cannot be undone.
        </DeleteModal>
      ) : null}
      {dialog?.kind === 'delete-kr' ? (
        <DeleteModal title="Delete this key result?" request={() => goalService.deleteKeyResult(currentKr.id)} onClose={close} onDeleted={saved}>
          &ldquo;{currentKr.title}&rdquo; goes away with all its past updates. This cannot be undone.
        </DeleteModal>
      ) : null}
    </div>
  )
}
