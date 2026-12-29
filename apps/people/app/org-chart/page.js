'use client'

import { useState } from 'react'
import { Button, Card } from '@webfudge/ui'
import { ChevronDown, ChevronRight, Network } from 'lucide-react'
import { EmptyState, Loading, Notice, Page, PersonCell, screen } from '../../components/shared'
import { peopleApi } from '../../lib/api'
import { plural } from '../../lib/format'
import { useLoad } from '../../lib/useLoad'

function Branch({ person, kids, depth = 0 }) {
  const mine = kids.get(person.id) || []
  const [open, setOpen] = useState(depth < 2)
  return (
    <li>
      <div className="flex items-center gap-2 py-2">
        {mine.length ? <Button variant="ghost" size="sm" rounded="pill" className="!px-1.5" aria-expanded={open} aria-label={`${open ? 'Hide' : 'Show'} the team of ${person.name}`} onClick={() => setOpen(!open)}>{open ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}</Button> : <span className="w-7" />}
        <PersonCell person={person} href={`/people/${person.id}`} />
        {mine.length ? <span className="ml-auto text-xs text-ink-2">{plural(mine.length, 'report')}</span> : null}
      </div>
      {open && mine.length ? <ul className="ml-3 border-l border-line pl-4">{mine.map((k) => <Branch key={k.id} person={k} kids={kids} depth={depth + 1} />)}</ul> : null}
    </li>
  )
}

function OrgChart() {
  const { data, error } = useLoad(() => peopleApi.employees.list(), [])
  const ids = new Set((data || []).map((e) => e.id))
  const kids = new Map()
  for (const e of data || []) if (ids.has(e.manager?.id)) kids.set(e.manager.id, [...(kids.get(e.manager.id) || []), e])
  const top = (data || []).filter((e) => !ids.has(e.manager?.id)).sort((a, b) => (kids.get(b.id)?.length || 0) - (kids.get(a.id)?.length || 0))
  return (
    <Page title="Org chart" subtitle="Who reports to whom. Approvals follow these lines." breadcrumb={[{ label: 'People' }, { label: 'Org chart' }]}>
      <Notice error={error} />
      {!data ? (error ? null : <Loading />) : <Card>{top.length ? <ul className="divide-y divide-line">{top.map((p) => <Branch key={p.id} person={p} kids={kids} />)}</ul> : <EmptyState icon={Network} title="No one here yet" description="Add employees and choose who they report to." />}</Card>}
    </Page>
  )
}

export default screen('directory', 'Org chart', OrgChart)
