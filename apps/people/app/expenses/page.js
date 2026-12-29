'use client'

import { useState } from 'react'
import { Button, KPICard, TabsWithActions } from '@webfudge/ui'
import { Plus, Receipt, Trash2 } from 'lucide-react'
import { DataTable, EmptyState, FormModal, KpiRow, NameCell, Notice, Page, PersonCell, RowAction, RowActions, StatusBadge, screen } from '../../components/shared'
import { fileUrl, listProjects, peopleApi } from '../../lib/api'
import { EXPENSE_CATEGORY, REQUEST_STATUS, labelOf } from '../../lib/constants'
import { longDate, money, plural, today } from '../../lib/format'
import { useAction, useLoad } from '../../lib/useLoad'
import { useViewer } from '../../lib/viewer'

function Expenses() {
  const { me, can } = useViewer()
  const team = can('team')
  const [tab, setTab] = useState(me.employeeId ? 'mine' : 'team')
  const [adding, setAdding] = useState(false)
  const list = useLoad(() => peopleApi.expenses.list({ scope: tab === 'mine' ? 'mine' : can('hr') ? undefined : 'team' }), [tab])
  // Projects come from Fudge Work, so a claim counts as a cost of that project.
  const projects = useLoad(() => (me.apps.pm ? listProjects().catch(() => []) : Promise.resolve([])), [])
  const { busy, error, run } = useAction(list.reload)
  const rows = list.data || []
  const of = (s) => rows.filter((r) => r.status === s)
  const sum = (a) => a.reduce((n, r) => n + Number(r.amount), 0)
  const card = (title, s) => <KPICard title={title} value={money(sum(of(s)))} subtitle={plural(of(s).length, 'claim')} />
  return (
    <Page title="Expenses" subtitle="Claim what you spent. Approved claims are paid with the next salary." breadcrumb={[{ label: 'Pay' }, { label: 'Expenses' }]} actions={me.employeeId ? <Button rounded="pill" onClick={() => setAdding(true)}><Plus className="mr-2 h-4 w-4" />New claim</Button> : null}>
      <Notice error={error || list.error} />
      {team && me.employeeId ? <TabsWithActions variant="pill" activeTab={tab} onTabChange={setTab} tabs={[{ key: 'mine', label: 'Mine' }, { key: 'team', label: 'Team' }]} /> : null}
      <KpiRow>{card('Waiting', 'pending')}{card('Approved', 'approved')}{card('Paid', 'paid')}</KpiRow>
      <DataTable rows={list.data} loading={list.loading} columns={[
        tab === 'team' && { key: 'employee', title: 'Person', render: (e) => <PersonCell person={e} /> },
        { key: 'title', title: 'Claim', render: (v, r) => <NameCell title={v} subtitle={[labelOf(EXPENSE_CATEGORY, r.category), r.project?.name].filter(Boolean).join(' · ')} /> },
        { key: 'spentOn', title: 'Spent on', render: longDate },
        { key: 'amount', title: 'Amount', render: money },
        { key: 'receiptUrl', title: 'Receipt', render: (u) => (u ? <a className="text-accent hover:underline" href={fileUrl(u)} target="_blank" rel="noreferrer">Open</a> : '–') },
        { key: 'status', title: 'Status', render: (s, r) => <div><StatusBadge status={s} map={REQUEST_STATUS} />{r.decisionNote ? <p className="mt-1 max-w-xs text-xs text-ink-2">{r.decisionNote}</p> : null}</div> },
        { key: 'act', title: '', render: (_, r) => (r.status === 'pending' && r.employee?.id === me.employeeId ? <RowActions><RowAction label={`Delete ${r.title}`} icon={Trash2} danger disabled={Boolean(busy)} onClick={() => window.confirm(`Delete ${r.title}?`) && run('delete', () => peopleApi.expenses.remove(r.id))} /></RowActions> : null) },
      ].filter(Boolean)} empty={<EmptyState icon={Receipt} title="No claims yet" description="Add a bill and your manager gets it for approval." />} />
      <FormModal open={adding && {}} title="New claim" submitLabel="Send claim"
        fields={[
          { name: 'title', label: 'What was it for', required: true, placeholder: 'Cab to client office' },
          { name: 'category', label: 'Category', type: 'select', options: EXPENSE_CATEGORY, default: 'travel' },
          { name: 'amount', label: 'Amount (₹)', type: 'number', required: true, min: 1, step: '0.01' },
          { name: 'spentOn', label: 'Spent on', type: 'date', required: true, default: today(), max: today() },
          projects.data?.length && { name: 'project', label: 'Project', type: 'select', numeric: true, placeholder: 'Not for a project', options: projects.data.map((p) => [p.id, p.name]), wide: true },
          { name: 'receipt', label: 'Receipt', type: 'file' },
          { name: 'notes', label: 'Notes', type: 'textarea', rows: 2 },
        ].filter(Boolean)}
        onClose={() => setAdding(false)} onSubmit={({ receipt, ...b }) => peopleApi.expenses.create({ ...b, receiptUrl: receipt?.url })} onDone={() => { setAdding(false); list.reload() }} />
    </Page>
  )
}

export default screen('self', 'Expenses', Expenses)
