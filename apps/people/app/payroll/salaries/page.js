'use client'

import { useState } from 'react'
import { Badge, Button } from '@webfudge/ui'
import { Banknote } from 'lucide-react'
import { SalaryModal } from '../../../components/SalaryCard'
import { DataTable, EmptyState, Notice, PersonCell } from '../../../components/shared'
import { peopleApi } from '../../../lib/api'
import { longDate, money } from '../../../lib/format'
import { useLoad } from '../../../lib/useLoad'
import { useViewer } from '../../../lib/viewer'

export default function SalariesPage() {
  const { me } = useViewer()
  const { data, error, loading, reload } = useLoad(() => peopleApi.salaries.list().then((rows) => rows.map((r) => ({ ...r, id: r.employee.id }))), [])
  const [editing, setEditing] = useState(null)
  const without = (data || []).filter((r) => r.annualCtc == null && !r.next).length
  return (
    <>
      <Notice error={error} />
      {without ? <Notice tone="warning">{without === 1 ? '1 person has' : `${without} people have`} no salary and will be left out of payroll.</Notice> : null}
      <DataTable rows={data} loading={loading} columns={[
        { key: 'employee', title: 'Person', render: (e) => <PersonCell person={e} href={`/people/${e.id}`} /> },
        { key: 'annualCtc', title: 'A year', render: (v) => (v == null ? '–' : money(v)) },
        { key: 'components', title: 'Gross a month', render: (c) => (c ? money(c.gross) : '–') },
        { key: 'effectiveFrom', title: 'Since', render: (d, r) => <div><p>{longDate(d)}</p>{r.next ? <p className="text-xs text-ink-2">{money(r.next.annualCtc)} from {longDate(r.next.effectiveFrom)}</p> : null}</div> },
        { key: 'hasBank', title: 'Ready to pay', render: (_, r) => <span className="flex gap-1.5">{r.hasBank ? <Badge variant="success">Bank</Badge> : <Badge variant="warning">No bank details</Badge>}{r.hasPan ? null : <Badge variant="warning">No PAN</Badge>}</span> },
        { key: 'act', title: '', render: (_, r) => (r.employee.id === me.employeeId && me.role === 'hr' ? <span className="text-xs text-ink-2">An admin sets yours</span> : <Button size="sm" variant="secondary" rounded="pill" onClick={() => setEditing({ ...r.employee, annualCtc: r.annualCtc })}>{r.annualCtc == null ? 'Set salary' : 'Change'}</Button>) },
      ]} empty={<EmptyState icon={Banknote} title="No employees yet" description="Add people in the directory first." />} />
      <SalaryModal open={Boolean(editing)} employee={editing} onClose={() => setEditing(null)} onDone={() => { setEditing(null); reload() }} />
    </>
  )
}
