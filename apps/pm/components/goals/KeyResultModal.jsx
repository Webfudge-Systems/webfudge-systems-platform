'use client'

import { useEffect, useMemo, useState } from 'react'
import { Button, Checkbox, InlineNotice, Input, Modal, SegmentedControl, Select, Spinner } from '@webfudge/ui'
import goalService from '../../lib/api/goalService'
import taskService from '../../lib/api/taskService'
import { userOptions } from './goalUi'
import useSave from '../useSave'

const isNumber = (v) => String(v).trim() !== '' && Number.isFinite(Number(v))

/** Whole projects (every top-level task counts, now and later) and / or hand-picked tasks. */
function LinkedWork({ projects, projectIds, tasks, onProjects, onTasks }) {
  const [from, setFrom] = useState('')
  const [found, setFound] = useState([])
  const [loading, setLoading] = useState(false)

  useEffect(() => {
    setFound([])
    if (!from) return undefined
    let live = true
    setLoading(true)
    taskService
      .getTasksByProject(from, { pageSize: 200, sort: 'name:asc' })
      .then((res) => live && setFound((res?.data || []).map((t) => ({ id: t.id, name: t.name || t.attributes?.name }))))
      .catch(() => {})
      .finally(() => live && setLoading(false))
    return () => {
      live = false
    }
  }, [from])

  const picked = useMemo(() => new Set(tasks.map((t) => t.id)), [tasks])
  const shown = [...tasks, ...found.filter((t) => !picked.has(t.id))]
  const box = 'max-h-48 space-y-2.5 overflow-y-auto rounded-ctl bg-canvas p-3'

  return (
    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
      <div className="min-w-0">
        <p className="text-xs font-medium text-ink-2">Whole projects</p>
        <p className="mb-2 text-xs text-ink-2">Every task counts, also ones added later.</p>
        <div className={box}>
          {projects.map((p) => (
            <Checkbox
              key={p.id}
              label={p.name}
              containerClassName="!flex"
              checked={projectIds.includes(p.id)}
              onChange={(on) => onProjects(on ? [...projectIds, p.id] : projectIds.filter((x) => x !== p.id))}
            />
          ))}
          {projects.length ? null : <p className="text-xs text-ink-2">No projects yet.</p>}
        </div>
      </div>
      <div className="min-w-0">
        <p className="text-xs font-medium text-ink-2">Or single tasks</p>
        <p className="mb-2 text-xs text-ink-2">Pick a project, then tick its tasks.</p>
        <Select
          aria-label="Project to pick tasks from"
          value={from}
          onChange={setFrom}
          placeholder="Choose a project"
          options={projects.map((p) => ({ value: p.id, label: p.name }))}
        />
        {shown.length || loading || from ? (
          <div className={`${box} mt-2`}>
            {shown.map((t) => (
              <Checkbox
                key={t.id}
                label={t.name}
                containerClassName="!flex"
                checked={picked.has(t.id)}
                onChange={(on) => onTasks(on ? [...tasks, t] : tasks.filter((x) => x.id !== t.id))}
              />
            ))}
            {loading ? <Spinner /> : null}
            {!loading && from && !found.length ? <p className="text-xs text-ink-2">No tasks in this project.</p> : null}
          </div>
        ) : null}
      </div>
    </div>
  )
}

/** Create or edit a key result. Linked-task results follow their tasks, the others are checked in by hand. */
export default function KeyResultModal({ objective, kr, users, projects, onClose, onSaved }) {
  const [d, setD] = useState(() => ({
    title: kr?.title || '',
    metricType: kr?.metricType || 'number',
    startValue: String(kr?.startValue ?? 0),
    targetValue: kr ? String(kr.targetValue ?? 100) : '',
    unit: kr?.metricType === 'number' ? kr.unit || '' : '',
    ownerId: kr?.owner?.id ? String(kr.owner.id) : '',
    projectIds: (kr?.projects || []).map((p) => p.id),
    tasks: kr?.tasks || [],
  }))
  const { saving, error, save } = useSave(onSaved)
  const set = (k, v) => setD((x) => ({ ...x, [k]: v }))
  const byTasks = d.metricType === 'tasks'
  const valid = d.title.trim() && (byTasks || (isNumber(d.targetValue) && isNumber(d.startValue)))

  const submit = (e) => {
    e.preventDefault()
    const data = { title: d.title, metricType: d.metricType, ownerId: d.ownerId ? Number(d.ownerId) : kr ? null : undefined }
    if (byTasks) {
      data.projectIds = d.projectIds
      data.taskIds = d.tasks.map((t) => t.id)
    } else {
      data.startValue = Number(d.startValue)
      data.targetValue = Number(d.targetValue)
      data.unit = d.metricType === 'percent' ? '%' : d.unit
    }
    save(() => (kr ? goalService.updateKeyResult(kr.id, data) : goalService.createKeyResult(objective.id, data)))
  }

  return (
    <Modal isOpen onClose={onClose} size="lg" title={kr ? 'Edit key result' : 'Add key result'} description={objective.title}>
      <form onSubmit={submit} className="space-y-4">
        <Input
          label="Key result"
          aria-label="Key result"
          value={d.title}
          onChange={(e) => set('title', e.target.value)}
          placeholder="Reach 200 newsletter signups"
          maxLength={200}
          autoFocus
        />
        {kr ? null : (
          <div>
            <p className="mb-1.5 text-xs font-medium text-ink-2">Measured by</p>
            <SegmentedControl
              size="sm"
              aria-label="Measured by"
              pillClassName="bg-ink"
              value={d.metricType}
              onChange={(v) => setD((x) => ({ ...x, metricType: v, targetValue: v === 'percent' && !x.targetValue ? '100' : x.targetValue }))}
              options={[
                { value: 'number', label: 'A number' },
                { value: 'percent', label: 'A percentage' },
                { value: 'tasks', label: 'Tasks done' },
              ]}
            />
          </div>
        )}
        {byTasks ? (
          <LinkedWork
            projects={projects}
            projectIds={d.projectIds}
            tasks={d.tasks}
            onProjects={(v) => set('projectIds', v)}
            onTasks={(v) => set('tasks', v)}
          />
        ) : (
          <div className="grid grid-cols-2 gap-4 sm:grid-cols-3">
            <Input label="Starting at" aria-label="Starting at" inputMode="decimal" value={d.startValue} onChange={(e) => set('startValue', e.target.value)} />
            <Input
              label="Target"
              aria-label="Target"
              inputMode="decimal"
              value={d.targetValue}
              onChange={(e) => set('targetValue', e.target.value)}
              placeholder={d.metricType === 'percent' ? '100' : '200'}
            />
            {d.metricType === 'number' ? (
              <Input label="Unit (optional)" aria-label="Unit" value={d.unit} onChange={(e) => set('unit', e.target.value)} placeholder="signups" maxLength={20} />
            ) : null}
          </div>
        )}
        <Select
          label="Owner"
          containerClassName="sm:w-1/2 sm:pr-2"
          value={d.ownerId}
          onChange={(v) => set('ownerId', v)}
          placeholder={kr ? 'Nobody' : 'Same as the objective'}
          options={userOptions(users)}
        />
        {error ? <InlineNotice tone="error">{error}</InlineNotice> : null}
        <Modal.Footer>
          <Button type="button" variant="outline" rounded="pill" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" rounded="pill" loading={saving} disabled={!valid}>
            {kr ? 'Save' : 'Add key result'}
          </Button>
        </Modal.Footer>
      </form>
    </Modal>
  )
}
