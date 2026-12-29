'use client'

import { Badge, Card, PlanGate } from '@webfudge/ui'
import { Activity } from 'lucide-react'
import { EmptyState, Loading, Notice, Page, PersonCell, screen } from '../../components/shared'
import { peopleApi } from '../../lib/api'
import { useLoad } from '../../lib/useLoad'

function List() {
  const { data, error } = useLoad(() => peopleApi.signals(), [])
  if (!data) return error ? <Notice error={error} /> : <Loading />
  if (!data.length) return <Card><EmptyState icon={Activity} title="Nothing stands out" description="Long hours, no time off, late starts and overdue work show here." /></Card>
  return (
    <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
      {data.map((s) => (
        <Card key={s.employee.id}>
          <div className="flex items-start justify-between gap-3"><PersonCell person={s.employee} href={`/people/${s.employee.id}`} /><Badge variant={s.level === 'high' ? 'danger' : 'warning'}>{s.level === 'high' ? 'Talk soon' : 'Keep an eye'}</Badge></div>
          <ul className="mt-4 space-y-1.5 text-sm text-ink">{s.reasons.map((r) => <li key={r.key}>{r.text}</li>)}</ul>
          {s.manager ? <p className="mt-3 text-xs text-ink-2">Reports to {s.manager.name}</p> : null}
        </Card>
      ))}
    </div>
  )
}

const Signals = () => (
  <Page title="Team signals" subtitle="Simple rules over hours, leave and tasks. A reason to ask how someone is doing, not a score." breadcrumb={[{ label: 'Team signals' }]}>
    <PlanGate feature="people.signals"><List /></PlanGate>
  </Page>
)

export default screen('team', 'Team signals', Signals)
