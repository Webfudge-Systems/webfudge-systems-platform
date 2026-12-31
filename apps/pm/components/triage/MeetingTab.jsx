'use client'

import { useEffect, useState } from 'react'
import { Check, ListChecks, Sparkles } from 'lucide-react'
import { Button, Card, Checkbox, EmptyState, InlineNotice, Input, ListSkeleton, Select, Textarea } from '@webfudge/ui'
import projectService from '../../lib/api/projectService'
import smartTriageService from '../../lib/api/smartTriageService'
import taskListService from '../../lib/api/taskListService'
import { ErrorNotice, LanguageField, PRIORITIES, fmtDate, plural, toError } from './shared'

const MAX_NOTES = 30000

function ActionItem({ item, team, onEdit }) {
  return (
    <li className="flex gap-3 py-4">
      <Checkbox aria-label={`Include ${item.title}`} containerClassName="pt-3" checked={item.include} onChange={(include) => onEdit({ include })} />
      <div className={`min-w-0 flex-1 space-y-2 ${item.include ? '' : 'opacity-50'}`}>
        <Input aria-label="Task title" className="font-medium" value={item.title} onChange={(e) => onEdit({ title: e.target.value })} maxLength={200} />
        {item.description ? <p className="text-xs text-ink-2">{item.description}</p> : null}
        <div className="flex flex-wrap gap-2">
          <Select
            aria-label="Owner"
            containerClassName="w-full sm:w-52"
            value={item.assigneeId || ''}
            onChange={(v) => onEdit({ assigneeId: v ? Number(v) : null })}
            placeholder={item.ownerName && !item.assigneeId ? `No match for ${item.ownerName}` : 'No owner'}
            options={team.map((m) => ({ value: m.userId, label: m.name }))}
          />
          <Input
            aria-label="Due date"
            type="date"
            containerClassName="w-[calc(60%-0.25rem)] sm:w-40"
            className="px-3"
            value={item.scheduledDate || ''}
            onChange={(e) => onEdit({ scheduledDate: e.target.value || null })}
          />
          <Select
            aria-label="Priority"
            containerClassName="w-[calc(40%-0.25rem)] sm:w-32"
            allowEmpty={false}
            value={item.priority}
            onChange={(priority) => onEdit({ priority })}
            options={PRIORITIES}
          />
        </div>
      </div>
    </li>
  )
}

export default function MeetingTab({ language, onLanguage, onCreated }) {
  const [meetings, setMeetings] = useState(null)
  const [meetingId, setMeetingId] = useState('')
  const [notes, setNotes] = useState('')
  const [items, setItems] = useState(null)
  const [team, setTeam] = useState([])
  const [projects, setProjects] = useState([])
  const [projectId, setProjectId] = useState('')
  const [lists, setLists] = useState([])
  const [taskListId, setTaskListId] = useState('')
  const [busy, setBusy] = useState('')
  const [error, setError] = useState(null)
  const [notice, setNotice] = useState('')

  useEffect(() => {
    smartTriageService
      .meetings()
      .then((r) => setMeetings(Array.isArray(r?.data) ? r.data : []))
      .catch((e) => {
        setMeetings([])
        setError(toError(e))
      })
    projectService
      .getAllProjects({ pageSize: 100 })
      .then((r) => setProjects((r?.data || []).map((p) => ({ value: p.id, label: p.name ?? p.attributes?.name ?? `Project #${p.id}` }))))
      .catch(() => {})
  }, [])

  useEffect(() => {
    setTaskListId('')
    setLists([])
    if (!projectId) return undefined
    let live = true
    taskListService
      .listForProject(projectId)
      .then((r) => live && setLists(r))
      .catch(() => {})
    return () => {
      live = false
    }
  }, [projectId])

  const find = (id) => (meetings || []).find((m) => String(m.id) === String(id))
  const meeting = find(meetingId)

  const pickMeeting = (id) => {
    // Bring in the saved notes, but never over something typed by hand.
    if (!notes.trim() || notes === meeting?.notes) setNotes(find(id)?.notes || '')
    setMeetingId(id)
    setItems(null)
    setNotice('')
  }

  const extract = async () => {
    setBusy('extract')
    setError(null)
    setNotice('')
    try {
      const res = await smartTriageService.extract(meetingId, notes, language)
      setTeam(res?.data?.team || [])
      setItems((res?.data?.items || []).map((it, i) => ({ ...it, key: i, include: true })))
    } catch (e) {
      setError(toError(e))
    } finally {
      setBusy('')
    }
  }

  const edit = (key, patch) => setItems((xs) => xs.map((x) => (x.key === key ? { ...x, ...patch } : x)))
  const chosen = (items || []).filter((x) => x.include && x.title.trim())

  const create = async () => {
    setBusy('create')
    setError(null)
    try {
      const res = await smartTriageService.createTasks(meetingId, {
        projectId: projectId ? Number(projectId) : null,
        taskListId: taskListId ? Number(taskListId) : null,
        items: chosen.map(({ title, description, assigneeId, scheduledDate, priority }) => ({
          title,
          description,
          assigneeId: assigneeId || null,
          scheduledDate: scheduledDate || null,
          priority,
        })),
      })
      setNotice(`${plural(res?.data?.count || 0, 'task')} created from "${meeting?.title}". You can undo this from Accounts, under AI approvals.`)
      setItems(null)
      onCreated?.()
    } catch (e) {
      setError(toError(e))
    } finally {
      setBusy('')
    }
  }

  const noMeetings = meetings && !meetings.length

  return (
    <div className="space-y-4">
      <ErrorNotice error={error} />
      {notice ? <InlineNotice tone="success">{notice}</InlineNotice> : null}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)] lg:items-start">
        <Card className="space-y-4 rounded-card shadow-card">
          <div>
            <Select
              label="Meeting"
              value={meetingId}
              onChange={pickMeeting}
              disabled={!meetings?.length}
              placeholder={noMeetings ? 'No meetings yet' : 'Choose a meeting'}
              options={(meetings || []).map((m) => ({ value: m.id, label: `${m.title} · ${fmtDate(m.startTime)}` }))}
            />
            {noMeetings ? <p className="mt-1.5 text-xs text-ink-2">Meetings from the last 60 days in Fudge Grow show up here.</p> : null}
          </div>
          <Textarea
            label="Notes or transcript"
            aria-label="Notes or transcript"
            rows={11}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="Asha to share the wireframes by Friday."
            maxLength={MAX_NOTES}
          />
          <div className="flex flex-wrap items-center justify-between gap-3">
            <LanguageField value={language} onChange={onLanguage} />
            <Button
              rounded="pill"
              variant={items?.length ? 'secondary' : 'primary'}
              loading={busy === 'extract'}
              disabled={!meetingId || !notes.trim() || Boolean(busy)}
              onClick={extract}
            >
              <Sparkles className="mr-1.5 h-4 w-4" aria-hidden />
              Find action items
            </Button>
          </div>
        </Card>

        <Card className="rounded-card shadow-card">
          {busy === 'extract' ? (
            <ListSkeleton rows={4} avatar={false} />
          ) : items?.length ? (
            <>
              <h2 className="text-base font-semibold text-ink">
                Action items <span className="font-normal tabular-nums text-ink-2">{items.length}</span>
              </h2>
              <p className="text-xs text-ink-2">Fix anything that is off and untick what you don&apos;t need.</p>
              <ul className="mt-1 divide-y divide-line">
                {items.map((it) => (
                  <ActionItem key={it.key} item={it} team={team} onEdit={(patch) => edit(it.key, patch)} />
                ))}
              </ul>
              <div className="flex flex-wrap items-end gap-3 border-t border-line pt-4">
                <Select label="Add to project" containerClassName="w-full sm:w-52" value={projectId} onChange={setProjectId} placeholder="No project" options={projects} />
                {lists.length ? (
                  <Select
                    label="List"
                    containerClassName="w-full sm:w-44"
                    value={taskListId}
                    onChange={setTaskListId}
                    placeholder="Default list"
                    options={lists.map((l) => ({ value: l.id, label: l.name }))}
                  />
                ) : null}
                <Button className="ml-auto" rounded="pill" loading={busy === 'create'} disabled={!chosen.length || Boolean(busy)} onClick={create}>
                  <Check className="mr-1.5 h-4 w-4" aria-hidden />
                  Create {plural(chosen.length, 'task')}
                </Button>
              </div>
            </>
          ) : (
            <EmptyState
              icon={ListChecks}
              title={items ? 'No action items in these notes' : 'Action items land here'}
              description={
                items ? 'Try notes that say who does what, and by when.' : 'Nexa reads the notes and lists who does what, so you can check it before any task is created.'
              }
            />
          )}
        </Card>
      </div>
    </div>
  )
}
