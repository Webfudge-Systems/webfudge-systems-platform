'use client'

import { useState } from 'react'
import { Button, Card, Checkbox, Modal } from '@webfudge/ui'
import { peopleApi } from '../lib/api'
import { plural } from '../lib/format'
import { useAction, useLoad } from '../lib/useLoad'
import { Loading, Notice } from './shared'

function Picker({ onDone, onCancel }) {
  const { data, error } = useLoad(() => peopleApi.employees.importable(), [])
  const [off, setOff] = useState([])
  const { busy, error: saveError, run } = useAction(onDone)
  if (!data) return error ? <Notice error={error} /> : <Loading />
  const chosen = data.filter((m) => !off.includes(m.userId))
  return (
    <div className="space-y-4">
      <ul className="max-h-80 divide-y divide-line overflow-y-auto">
        {data.map((m) => (
          <li key={m.userId} className="py-3">
            <Checkbox label={m.name} description={[m.email, m.department?.name].filter(Boolean).join(' · ')} checked={!off.includes(m.userId)} onChange={(on) => setOff(on ? off.filter((x) => x !== m.userId) : [...off, m.userId])} />
          </li>
        ))}
      </ul>
      <Notice error={saveError} />
      <div className="flex justify-end gap-2">
        <Button variant="secondary" rounded="pill" onClick={onCancel}>Cancel</Button>
        <Button loading={Boolean(busy)} rounded="pill" disabled={!chosen.length || Boolean(busy)} onClick={() => run('add', () => peopleApi.employees.importTeam(chosen.map((m) => m.userId)))}>{busy ? 'Adding…' : `Add ${plural(chosen.length, 'person', 'people')}`}</Button>
      </div>
    </div>
  )
}

/** Turns people who already use Fudge OS into employee records, so nobody is typed in twice. */
export default function ImportTeam({ count, onDone }) {
  const [open, setOpen] = useState(false)
  return (
    <Card>
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <p className="text-base font-semibold text-ink">{plural(count, 'person', 'people')} in your workspace {count === 1 ? 'has' : 'have'} no employee record</p>
          <p className="text-sm text-ink-2">Add them once and their leave, attendance and pay start here.</p>
        </div>
        <Button rounded="pill" variant="secondary" onClick={() => setOpen(true)}>Add from workspace</Button>
      </div>
      <Modal isOpen={open} onClose={() => setOpen(false)} title="Add people from your workspace" size="lg">
        {open ? <Picker onCancel={() => setOpen(false)} onDone={() => { setOpen(false); onDone?.() }} /> : null}
      </Modal>
    </Card>
  )
}
