'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { Button } from '@webfudge/ui'
import { Banknote } from 'lucide-react'
import { DataTable, EmptyState, FormModal, Notice, StatusBadge } from '../../components/shared'
import { peopleApi } from '../../lib/api'
import { RUN_STATUS } from '../../lib/constants'
import { longDate, money, monthLabel, thisMonth } from '../../lib/format'
import { useLoad } from '../../lib/useLoad'

export default function RunsPage() {
  const router = useRouter()
  const { data, error, loading } = useLoad(() => peopleApi.runs.list(), [])
  const [open, setOpen] = useState(false)
  const start = <Button rounded="pill" onClick={() => setOpen(true)}>Prepare a month</Button>
  return (
    <>
      <Notice error={error} />
      {data?.length ? <div className="flex justify-end">{start}</div> : null}
      <DataTable rows={data} loading={loading} onRowClick={(r) => router.push(`/payroll/${r.id}`)} columns={[
        { key: 'month', title: 'Month', render: (m) => <span className="font-semibold text-ink">{monthLabel(m)}</span> },
        { key: 'totals', title: 'People', render: (t) => t?.employees ?? '–' },
        { key: 'gross', title: 'Gross', render: (_, r) => money(r.totals?.gross) },
        { key: 'net', title: 'Net pay', render: (_, r) => money(r.totals?.netPay) },
        { key: 'cost', title: 'Company cost', render: (_, r) => money(r.totals?.employerCost) },
        { key: 'paidAt', title: 'Paid on', render: longDate },
        { key: 'status', title: 'Status', render: (s) => <StatusBadge status={s} map={RUN_STATUS} /> },
      ]} empty={<EmptyState icon={Banknote} title="No payroll yet" description="Set salaries first, then prepare the month." action={start} />} />
      <FormModal open={open && {}} size="md" title="Prepare payroll" subtitle="Makes a draft you can check and change. Nobody is told until you approve it." submitLabel="Prepare"
        fields={[{ name: 'month', label: 'Month', type: 'month', required: true, default: thisMonth(), max: thisMonth(), wide: true }]}
        onClose={() => setOpen(false)} onSubmit={(b) => peopleApi.runs.create(b.month)} onDone={(r) => router.push(`/payroll/${r.id}`)} />
    </>
  )
}
