'use client'

import { useState } from 'react'
import { Button, Input, Modal, Select } from '@webfudge/ui'
import { dayLabel, hours, weekName, weekRange } from './capacityUtils'

const PRESETS = [1, 2, 4, 8, 16]

const parseHours = (v, max) => {
  if (String(v).trim() === '') return { value: null }
  const n = Number(v)
  return Number.isFinite(n) && n >= 0 && n <= max ? { value: n } : { error: `Enter 0 to ${max} hours` }
}

function EstimateField({ value, onChange, error, autoFocus }) {
  return (
    <div>
      <Input
        label="Estimate (hours)"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        inputMode="decimal"
        placeholder="e.g. 4"
        aria-label="Estimate in hours"
        error={error}
        autoFocus={autoFocus}
      />
      <div className="mt-2 flex flex-wrap gap-1.5">
        {PRESETS.map((h) => (
          <Button
            key={h}
            type="button"
            size="sm"
            rounded="pill"
            variant={Number(value) === h ? 'secondary' : 'muted'}
            onClick={() => onChange(String(h))}
          >
            {h}h
          </Button>
        ))}
      </div>
    </div>
  )
}

/** Weeks to choose from; keeps the task's own week selected when it has one. */
const weekOptions = (weekStarts) =>
  weekStarts.map((ws) => {
    const name = weekName(ws)
    const range = weekRange(ws)
    return { value: ws, label: name === range ? range : `${name} (${range})` }
  })

/** Plan one task: who, which week, how long. The click alternative to dragging. */
export function TaskPlanModal({ target, people, weekStarts, manager, onClose, onSave }) {
  const { task, userId, weekStart } = target
  const [person, setPerson] = useState(String(userId))
  const [week, setWeek] = useState(weekStart || '')
  const [estimate, setEstimate] = useState(task.estimatedHours == null ? '' : String(task.estimatedHours))
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)

  const submit = async (e) => {
    e.preventDefault()
    const h = parseHours(estimate, 500)
    if (h.error) return setError(h.error)
    setSaving(true)
    await onSave({ userId: Number(person), weekStart: week || null, estimatedHours: h.value })
    setSaving(false)
  }

  const due = task.scheduledDate
    ? `${task.overdue ? 'Overdue since' : 'Due'} ${dayLabel(task.scheduledDate, { weekday: 'short', day: 'numeric', month: 'short' })}`
    : 'No due date'

  return (
    <Modal isOpen onClose={onClose} size="md" title={task.name} description={[task.project?.name, due].filter(Boolean).join(' · ')}>
      <form onSubmit={submit} className="space-y-4">
        <EstimateField
          value={estimate}
          onChange={(v) => {
            setEstimate(v)
            setError('')
          }}
          error={error}
          autoFocus
        />
        {manager ? (
          <div className="grid gap-4 sm:grid-cols-2">
            <Select
              label="Person"
              value={person}
              onChange={setPerson}
              allowEmpty={false}
              options={people.map((p) => ({ value: String(p.userId), label: p.name }))}
            />
            <Select
              label="Week"
              value={week}
              onChange={setWeek}
              allowEmpty={!weekStart}
              placeholder="Not planned"
              options={weekOptions(weekStarts)}
            />
          </div>
        ) : null}
        <Modal.Footer>
          <Button as="a" href={`/tasks/${task.id}`} variant="ghost" rounded="pill" className="sm:mr-auto">
            Open task
          </Button>
          <Button type="button" variant="outline" rounded="pill" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" rounded="pill" loading={saving}>
            Save
          </Button>
        </Modal.Footer>
      </form>
    </Modal>
  )
}

/** Add a task straight into someone's week. */
export function AddTaskModal({ target, onClose, onSave }) {
  const [name, setName] = useState('')
  const [estimate, setEstimate] = useState('')
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)

  const submit = async (e) => {
    e.preventDefault()
    const h = parseHours(estimate, 500)
    if (h.error) return setError(h.error)
    setSaving(true)
    await onSave({ name: name.trim(), estimatedHours: h.value })
    setSaving(false)
  }

  return (
    <Modal
      isOpen
      onClose={onClose}
      size="md"
      title={`Add task for ${target.row.name}`}
      description={`${weekName(target.cell.weekStart)}, ${hours(Math.max(0, target.cell.capacity - target.cell.allocated))} free`}
    >
      <form onSubmit={submit} className="space-y-4">
        <Input label="Task name" value={name} onChange={(e) => setName(e.target.value)} aria-label="Task name" autoFocus />
        <EstimateField
          value={estimate}
          onChange={(v) => {
            setEstimate(v)
            setError('')
          }}
          error={error}
        />
        <Modal.Footer>
          <Button type="button" variant="outline" rounded="pill" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" rounded="pill" loading={saving} disabled={!name.trim()}>
            Add task
          </Button>
        </Modal.Footer>
      </form>
    </Modal>
  )
}

/** Weekly hours and role of one person. */
export function PersonModal({ row, onClose, onSave }) {
  const [capacity, setCapacity] = useState(String(row.capacity))
  const [role, setRole] = useState(row.jobRole || '')
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)

  const submit = async (e) => {
    e.preventDefault()
    const h = parseHours(capacity, 100)
    if (h.error || h.value == null) return setError(h.error || 'Enter 0 to 100 hours')
    setSaving(true)
    await onSave({ weeklyCapacityHours: h.value, jobRole: role.trim() })
    setSaving(false)
  }

  return (
    <Modal isOpen onClose={onClose} size="md" title={row.name} description="Working hours and role used for planning.">
      <form onSubmit={submit} className="space-y-4">
        <div className="grid gap-4 sm:grid-cols-2">
          <Input
            label="Hours per week"
            value={capacity}
            onChange={(e) => {
              setCapacity(e.target.value)
              setError('')
            }}
            inputMode="decimal"
            aria-label="Hours per week"
            error={error}
            autoFocus
          />
          <Input label="Role" value={role} onChange={(e) => setRole(e.target.value)} placeholder="e.g. Designer" aria-label="Role" />
        </div>
        <Modal.Footer>
          <Button type="button" variant="outline" rounded="pill" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" rounded="pill" loading={saving}>
            Save
          </Button>
        </Modal.Footer>
      </form>
    </Modal>
  )
}
