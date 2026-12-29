'use client'

import { useState } from 'react'
import { Button, Checkbox, Modal, TabsWithActions, Textarea } from '@webfudge/ui'
import { Check, Inbox, X } from 'lucide-react'
import { DataTable, EmptyState, Notice, Page, PersonCell, RowAction, RowActions, screen } from '../../components/shared'
import { fileUrl, peopleApi } from '../../lib/api'
import { EXPENSE_CATEGORY, labelOf } from '../../lib/constants'
import { dateRange, money, plural, time } from '../../lib/format'
import { useAction, useLoad } from '../../lib/useLoad'

const key = (r) => `${r.kind}:${r.id}`
const KINDS = [['all', 'All'], ['leave', 'Leave'], ['attendance', 'Attendance'], ['expense', 'Expenses']]

function detail(r) {
  if (r.kind === 'leave') return plural(r.days, 'day')
  if (r.kind === 'attendance') return `${time(r.checkIn)} to ${time(r.checkOut)}`
  return money(r.amount)
}

function Approvals() {
  const { data, error, loading, reload } = useLoad(() => peopleApi.approvals(), [])
  const [tab, setTab] = useState('all')
  const [picked, setPicked] = useState([])
  const [declining, setDeclining] = useState(null)
  const [note, setNote] = useState('')
  const [skipped, setSkipped] = useState([])
  const { busy, error: actionError, run } = useAction(async (out) => {
    setSkipped((out?.results || []).filter((r) => !r.ok))
    setPicked([])
    setDeclining(null)
    setNote('')
    await reload()
  })
  const all = data || []
  const rows = all.filter((r) => tab === 'all' || r.kind === tab).map((r) => ({ ...r, key: key(r) }))
  const chosen = rows.filter((r) => picked.includes(r.key))
  const decide = (items, action, why) => run('decide', () => peopleApi.decide(items.map(({ kind, id }) => ({ kind, id })), action, why))

  const columns = [
    { key: 'pick', title: <Checkbox aria-label="Select all" checked={rows.length > 0 && chosen.length === rows.length} indeterminate={chosen.length > 0 && chosen.length < rows.length} onChange={(on) => setPicked(on ? rows.map((r) => r.key) : [])} />, render: (_, r) => <Checkbox aria-label={`Select ${r.employee.name}, ${r.title}`} checked={picked.includes(r.key)} onChange={(on) => setPicked(on ? [...picked, r.key] : picked.filter((k) => k !== r.key))} /> },
    { key: 'employee', title: 'Person', render: (e) => <PersonCell person={e} href={`/people/${e.id}`} /> },
    { key: 'title', title: 'Request', render: (t, r) => <div className="max-w-xs"><p className="text-sm text-ink">{r.kind === 'expense' ? `${t} (${labelOf(EXPENSE_CATEGORY, r.category)})` : t}</p>{r.project ? <p className="text-xs text-ink-2">For {r.project.name}</p> : null}{r.note ? <p className="line-clamp-2 text-xs text-ink-2">{r.note}</p> : null}</div> },
    { key: 'fromDate', title: 'When', render: (_, r) => dateRange(r.fromDate, r.toDate) },
    { key: 'days', title: 'Details', render: (_, r) => <span className="tabular-nums">{detail(r)}{r.receiptUrl ? <a className="ml-2 text-accent hover:underline" href={fileUrl(r.receiptUrl)} target="_blank" rel="noreferrer">Receipt</a> : null}</span> },
    { key: 'act', title: '', render: (_, r) => <RowActions><RowAction label="Approve" icon={Check} disabled={Boolean(busy)} onClick={() => decide([r], 'approve')} /><RowAction label="Decline" icon={X} danger disabled={Boolean(busy)} onClick={() => setDeclining([r])} /></RowActions> },
  ]

  return (
    <Page title="Approvals" subtitle="Leave, attendance and expense requests from your team." breadcrumb={[{ label: 'Approvals' }]}
      actions={chosen.length ? <><Button variant="secondary" rounded="pill" disabled={Boolean(busy)} onClick={() => setDeclining(chosen)}>Decline</Button><Button loading={Boolean(busy)} rounded="pill" disabled={Boolean(busy)} onClick={() => decide(chosen, 'approve')}>{busy ? 'Saving…' : `Approve ${chosen.length}`}</Button></> : null}>
      <Notice error={error || (declining ? null : actionError)} />
      {skipped.length ? <Notice tone="warning">{plural(skipped.length, 'request')} could not be decided: {[...new Set(skipped.map((s) => s.message))].join(' ')}</Notice> : null}
      <TabsWithActions variant="pill" activeTab={tab} onTabChange={(t) => { setTab(t); setPicked([]) }} tabs={KINDS.map(([k, label]) => ({ key: k, label, badge: k === 'all' ? all.length : all.filter((r) => r.kind === k).length }))} />
      <DataTable keyField="key" columns={columns} rows={data ? rows : null} loading={loading} empty={<EmptyState icon={Inbox} title="Nothing to approve" description="New requests from your team show up here." />} />
      <Modal isOpen={Boolean(declining)} onClose={() => setDeclining(null)} title={declining?.length > 1 ? `Decline ${declining.length} requests` : 'Decline request'}>
        <Textarea label="Reason (they will see this)" value={note} maxLength={200} onChange={(e) => setNote(e.target.value)} />
        <Notice error={actionError} className="mt-3" />
        <div className="mt-5 flex justify-end gap-2"><Button variant="secondary" rounded="pill" onClick={() => setDeclining(null)}>Cancel</Button><Button loading={Boolean(busy)} variant="danger" rounded="pill" disabled={Boolean(busy)} onClick={() => decide(declining, 'reject', note)}>{busy ? 'Saving…' : 'Decline'}</Button></div>
      </Modal>
    </Page>
  )
}

export default screen('approvals', 'Approvals', Approvals)
