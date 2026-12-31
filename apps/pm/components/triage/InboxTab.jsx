'use client'

import { useCallback, useEffect, useState } from 'react'
import Link from 'next/link'
import { Check, Inbox, RefreshCw, Sparkles } from 'lucide-react'
import { Button, Card, Checkbox, EmptyState, InlineNotice, Input, ListSkeleton, SegmentedControl, Select } from '@webfudge/ui'
import smartTriageService from '../../lib/api/smartTriageService'
import { ErrorNotice, LanguageField, PRIORITIES, fmtDate, plural, toError } from './shared'

const SOURCES = [
  { value: 'portal', label: 'Client portal' },
  { value: 'meeting', label: 'Meetings' },
  { value: 'team', label: 'Team' },
]
const sourceLabel = { portal: 'From the client portal', meeting: 'From a meeting' }

/** What Nexa suggests for one task: every part can be changed before accepting. */
function Suggestion({ task, draft, team, lists, busy, accepting, onEdit, onAccept, onDismiss }) {
  const own = lists.filter((l) => l.projectId === task.project?.id)
  return (
    <div className="fudge-rise mt-3 rounded-ctl bg-canvas p-3">
      {draft.reason ? (
        <p className="mb-3 flex gap-2 text-sm text-ink-2">
          <Sparkles className="mt-0.5 h-4 w-4 shrink-0 text-accent" aria-hidden />
          {draft.reason}
        </p>
      ) : null}
      <div className="flex flex-wrap items-end gap-3">
        <Select
          label="Assign to"
          containerClassName="w-full sm:w-60"
          value={draft.assigneeId || ''}
          onChange={(v) => onEdit({ assigneeId: v ? Number(v) : null })}
          placeholder="Nobody yet"
          options={team.map((m) => ({ value: m.userId, label: `${m.name} · ${m.openHours}h open` }))}
        />
        <Select
          label="Priority"
          containerClassName="w-[calc(40%-0.375rem)] sm:w-32"
          allowEmpty={false}
          value={draft.priority}
          onChange={(v) => onEdit({ priority: v })}
          options={PRIORITIES}
        />
        <Input
          label="Due"
          aria-label="Due date"
          type="date"
          containerClassName="w-[calc(60%-0.375rem)] sm:w-40"
          className="px-3"
          value={draft.scheduledDate || ''}
          onChange={(e) => onEdit({ scheduledDate: e.target.value || null })}
        />
        {own.length ? (
          <Select
            label="List"
            containerClassName="w-full sm:w-44"
            value={draft.taskListId || ''}
            onChange={(v) => onEdit({ taskListId: v ? Number(v) : null })}
            placeholder="Keep as it is"
            options={own.map((l) => ({ value: l.id, label: l.name }))}
          />
        ) : null}
        <div className="ml-auto flex items-center gap-1">
          <Button variant="ghost" rounded="pill" disabled={busy} onClick={onDismiss}>
            Dismiss
          </Button>
          <Button variant="secondary" rounded="pill" disabled={busy} loading={accepting} onClick={onAccept} aria-label={`Accept suggestion for ${task.name}`}>
            <Check className="mr-1.5 h-4 w-4" aria-hidden />
            Accept
          </Button>
        </div>
      </div>
    </div>
  )
}

export default function InboxTab({ language, onLanguage, reloadKey, onCount }) {
  const [tasks, setTasks] = useState(null)
  const [source, setSource] = useState('all')
  const [selected, setSelected] = useState(() => new Set())
  const [drafts, setDrafts] = useState({}) // taskId → editable suggestion
  const [team, setTeam] = useState([])
  const [lists, setLists] = useState([])
  const [busy, setBusy] = useState(null) // { kind: 'suggest' | 'apply', ids }
  const [refreshing, setRefreshing] = useState(false)
  const [error, setError] = useState(null)
  const [notice, setNotice] = useState('')
  const [warning, setWarning] = useState('')
  const [maxPerRun, setMaxPerRun] = useState(25)

  const load = useCallback(async () => {
    setError(null)
    setRefreshing(true)
    try {
      const res = await smartTriageService.inbox()
      setTasks(Array.isArray(res?.data) ? res.data : [])
      if (res?.meta?.maxPerRun) setMaxPerRun(res.meta.maxPerRun)
    } catch (e) {
      setError(toError(e))
    } finally {
      setRefreshing(false)
    }
  }, [])

  useEffect(() => {
    load()
  }, [load, reloadKey])

  useEffect(() => {
    if (tasks) onCount(tasks.length)
  }, [tasks, onCount])

  const all = tasks || []
  const count = (s) => all.filter((t) => t.source === s).length
  const visible = all.filter((t) => source === 'all' || t.source === source)
  const picked = visible.filter((t) => selected.has(t.id)).map((t) => t.id)
  const ready = visible.filter((t) => drafts[t.id]).map((t) => t.id)
  const open = visible.filter((t) => !drafts[t.id]).map((t) => t.id)
  const toSuggest = picked.length ? picked : open
  const runningMany = (kind) => busy?.kind === kind && !busy.single

  const select = (id, on) =>
    setSelected((s) => {
      const next = new Set(s)
      if (on) next.add(id)
      else next.delete(id)
      return next
    })

  const suggest = async (ids, single = false) => {
    const pick = ids.slice(0, maxPerRun)
    setBusy({ kind: 'suggest', ids: pick, single })
    setError(null)
    setNotice('')
    setWarning('')
    try {
      const res = await smartTriageService.suggest(pick, language)
      const d = res?.data || {}
      setTeam(d.team || [])
      // Lists come back only for the projects in this run, so keep the ones already known.
      setLists((prev) => [...prev.filter((l) => !(d.lists || []).some((x) => x.id === l.id)), ...(d.lists || [])])
      setDrafts((prev) => ({ ...prev, ...Object.fromEntries((d.suggestions || []).map((s) => [s.taskId, { ...s }])) }))
      setSelected(new Set())
      if (ids.length > pick.length) setWarning(`Nexa handles ${maxPerRun} tasks at a time, so ${ids.length - pick.length} are still waiting.`)
    } catch (e) {
      setError(toError(e))
    } finally {
      setBusy(null)
    }
  }

  const edit = (id, patch) => setDrafts((d) => ({ ...d, [id]: { ...d[id], ...patch } }))
  const drop = (ids) => setDrafts((d) => Object.fromEntries(Object.entries(d).filter(([k]) => !ids.includes(Number(k)))))

  const accept = async (ids, single = false) => {
    const items = ids.map((id) => {
      const s = drafts[id]
      const item = { taskId: id, priority: s.priority }
      if (s.assigneeId) item.assigneeId = Number(s.assigneeId)
      if (s.taskListId) item.taskListId = Number(s.taskListId)
      if (s.scheduledDate) item.scheduledDate = s.scheduledDate
      return item
    })
    setBusy({ kind: 'apply', ids, single })
    setError(null)
    setNotice('')
    setWarning('')
    try {
      const res = await smartTriageService.apply(items)
      const results = res?.data?.results || []
      const done = results.filter((r) => r.ok).map((r) => r.taskId)
      const failed = results.filter((r) => !r.ok)
      // Assigned tasks leave the inbox; the rest stay with what was just saved.
      setTasks((ts) =>
        ts
          .filter((t) => !(done.includes(t.id) && drafts[t.id]?.assigneeId))
          .map((t) => {
            if (!done.includes(t.id)) return t
            const s = drafts[t.id]
            const list = lists.find((l) => l.id === Number(s.taskListId))
            return { ...t, priority: s.priority, scheduledDate: s.scheduledDate || t.scheduledDate, taskList: list ? { id: list.id, name: list.name } : t.taskList }
          })
      )
      drop(done)
      if (done.length) setNotice(`${plural(done.length, 'task')} updated. You can undo this from Accounts, under AI approvals.`)
      if (failed.length) setWarning(`${plural(failed.length, 'task')} could not be updated: ${failed[0].error}`)
    } catch (e) {
      setError(toError(e))
    } finally {
      setBusy(null)
    }
  }

  if (!tasks) {
    return error ? (
      <div className="space-y-4">
        <ErrorNotice error={error} />
        {error.plan ? null : (
          <Button variant="secondary" rounded="pill" loading={refreshing} onClick={load}>
            Try again
          </Button>
        )}
      </div>
    ) : (
      <Card className="rounded-card shadow-card">
        <ListSkeleton rows={5} avatar={false} />
      </Card>
    )
  }

  const refreshButton = (
    <Button variant="ghost" size="sm" rounded="pill" className="!p-2" loading={refreshing} disabled={Boolean(busy)} onClick={load} aria-label="Refresh" title="Refresh">
      <RefreshCw className="h-4 w-4" aria-hidden />
    </Button>
  )

  return (
    <div className="space-y-4">
      {all.length ? (
        <Card className="rounded-card !p-3 shadow-card">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-3">
            <div className="max-w-full overflow-x-auto">
              <SegmentedControl
                size="sm"
                aria-label="Where the task came from"
                value={source}
                onChange={(v) => {
                  setSource(v)
                  setSelected(new Set())
                }}
                pillClassName="bg-ink"
                className="whitespace-nowrap"
                options={[{ value: 'all', label: 'All', count: all.length }, ...SOURCES.map((s) => ({ ...s, count: count(s.value) }))]}
              />
            </div>
            <LanguageField value={language} onChange={onLanguage} />
            <div className="flex flex-wrap items-center gap-2 sm:ml-auto">
              {refreshButton}
              {toSuggest.length ? (
                <Button
                  rounded="pill"
                  variant={ready.length ? 'secondary' : 'primary'}
                  loading={runningMany('suggest')}
                  disabled={Boolean(busy)}
                  onClick={() => suggest(toSuggest)}
                >
                  <Sparkles className="mr-1.5 h-4 w-4" aria-hidden />
                  {picked.length ? `Suggest for ${picked.length} selected` : ready.length ? `Suggest for ${open.length} more` : 'Suggest for all'}
                </Button>
              ) : null}
              {ready.length ? (
                <Button rounded="pill" loading={runningMany('apply')} disabled={Boolean(busy)} onClick={() => accept(ready)}>
                  <Check className="mr-1.5 h-4 w-4" aria-hidden />
                  Accept {plural(ready.length, 'suggestion')}
                </Button>
              ) : null}
            </div>
          </div>
        </Card>
      ) : null}

      <ErrorNotice error={error} />
      {warning ? <InlineNotice tone="warning">{warning}</InlineNotice> : null}
      {notice ? <InlineNotice tone="success">{notice}</InlineNotice> : null}

      <Card className="overflow-hidden rounded-card !p-0 shadow-card">
        {visible.length ? (
          <>
            <div className="border-b border-line px-4 py-3 sm:px-6">
              <Checkbox
                label={picked.length ? `${picked.length} selected` : `${plural(visible.length, 'open task')} without an owner`}
                aria-label="Select all tasks"
                checked={picked.length === visible.length}
                indeterminate={picked.length > 0}
                onChange={(on) => setSelected(new Set(on ? visible.map((t) => t.id) : []))}
              />
            </div>
            <ul className="divide-y divide-line">
              {visible.map((t) => {
                const draft = drafts[t.id]
                const meta = [t.project?.name, t.taskList?.name, sourceLabel[t.source]].filter(Boolean).join(' · ')
                const facts = [t.priority ? `${t.priority[0].toUpperCase()}${t.priority.slice(1)} priority` : null, t.scheduledDate ? `due ${fmtDate(t.scheduledDate)}` : null]
                return (
                  <li key={t.id} className="flex gap-3 px-4 py-3.5 sm:px-6">
                    <Checkbox aria-label={`Select ${t.name}`} containerClassName="self-start pt-px" checked={selected.has(t.id)} onChange={(on) => select(t.id, on)} />
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
                        <div className="min-w-0 flex-1 basis-48">
                          <Link href={`/tasks/${t.id}`} className="text-sm font-semibold text-ink hover:underline">
                            {t.name}
                          </Link>
                          {meta ? <p className="mt-0.5 text-xs text-ink-2">{meta}</p> : null}
                        </div>
                        {draft ? null : (
                          <>
                            <span className="text-xs text-ink-2">{facts.filter(Boolean).join(', ')}</span>
                            <Button
                              size="sm"
                              variant="secondary"
                              rounded="pill"
                              loading={busy?.kind === 'suggest' && busy.ids.includes(t.id)}
                              disabled={Boolean(busy)}
                              onClick={() => suggest([t.id], true)}
                              aria-label={`Suggest for ${t.name}`}
                            >
                              Suggest
                            </Button>
                          </>
                        )}
                      </div>
                      {draft ? (
                        <Suggestion
                          task={t}
                          draft={draft}
                          team={team}
                          lists={lists}
                          busy={Boolean(busy)}
                          accepting={busy?.kind === 'apply' && busy.single && busy.ids[0] === t.id}
                          onEdit={(patch) => edit(t.id, patch)}
                          onAccept={() => accept([t.id], true)}
                          onDismiss={() => drop([t.id])}
                        />
                      ) : null}
                    </div>
                  </li>
                )
              })}
            </ul>
          </>
        ) : all.length ? (
          <EmptyState icon={Inbox} title="Nothing here from this source" />
        ) : (
          <EmptyState
            icon={Inbox}
            title="Every open task has an owner"
            description="New work without one, from your team, clients or meetings, shows up here so Nexa can suggest who takes it and by when."
            action={
              <Button variant="secondary" rounded="pill" loading={refreshing} onClick={load}>
                Check again
              </Button>
            }
          />
        )}
      </Card>
    </div>
  )
}
