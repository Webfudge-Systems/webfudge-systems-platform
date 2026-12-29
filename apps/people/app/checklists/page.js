'use client'

import { useState } from 'react'
import { Card, Checkbox, ProgressBar, TabsWithActions } from '@webfudge/ui'
import { ClipboardList } from 'lucide-react'
import { EmptyState, Loading, Notice, Page, PersonCell, screen } from '../../components/shared'
import { peopleApi } from '../../lib/api'
import { longDate, today } from '../../lib/format'
import { useAction, useLoad } from '../../lib/useLoad'

const TABS = [['onboarding', 'Joining'], ['exit', 'Leaving'], ['done', 'Finished']]
const inTab = (c, t) => (t === 'done' ? c.status === 'done' : c.status === 'open' && c.type === t)

function Checklists() {
  const { data, error, reload } = useLoad(() => peopleApi.checklists.list(), [])
  const [tab, setTab] = useState('onboarding')
  const { busy, error: actionError, run } = useAction(reload)
  const rows = (data || []).filter((c) => inTab(c, tab))
  return (
    <Page title="Joining and leaving" subtitle="A checklist for every new and departing colleague." breadcrumb={[{ label: 'People' }, { label: 'Joining and leaving' }]}>
      <Notice error={error || actionError} />
      <TabsWithActions variant="pill" activeTab={tab} onTabChange={setTab} tabs={TABS.map(([key, label]) => ({ key, label, badge: (data || []).filter((c) => inTab(c, key)).length }))} />
      {!data ? (error ? null : <Loading />) : rows.length === 0 ? <Card><EmptyState icon={ClipboardList} title="Nothing here" description={tab === 'exit' ? 'Start an exit from someone\'s profile.' : tab === 'done' ? 'Finished checklists stay here.' : 'Add an employee with the joining checklist turned on.'} /></Card> : (
        <div className="grid gap-4 lg:grid-cols-2">
          {rows.map((c) => {
            const done = c.items.filter((i) => i.done).length
            const late = c.status === 'open' && c.dueOn && c.dueOn < today()
            return (
              <Card key={c.id}>
                <div className="flex items-center justify-between gap-4"><PersonCell person={c.employee} href={`/people/${c.employee?.id}`} /><span className={`shrink-0 text-xs ${late ? 'text-rose-ink' : 'text-ink-2'}`}>{c.type === 'exit' ? 'Last day' : 'Due'} {longDate(c.dueOn)}</span></div>
                <ProgressBar className="mt-4" value={(done / c.items.length) * 100} label={false} size="sm" />
                <ul className="mt-4 space-y-3">{c.items.map((i) => <li key={i.key}><Checkbox label={i.label} checked={i.done} disabled={Boolean(busy)} onChange={(on) => run(i.key, () => peopleApi.checklists.toggle(c.id, i.key, on))} /></li>)}</ul>
              </Card>
            )
          })}
        </div>
      )}
    </Page>
  )
}

export default screen('hr', 'Joining and leaving', Checklists)
