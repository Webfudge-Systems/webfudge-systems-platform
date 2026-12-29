'use client'

import { useRouter } from 'next/navigation'
import { FileText } from 'lucide-react'
import { DataTable, EmptyState, Notice, Page, screen } from '../../components/shared'
import { peopleApi } from '../../lib/api'
import { longDate, money, monthLabel } from '../../lib/format'
import { useLoad } from '../../lib/useLoad'

function Payslips() {
  const router = useRouter()
  const { data, error, loading } = useLoad(() => peopleApi.payslips.list(), [])
  return (
    <Page title="My payslips" subtitle="What you were paid, month by month." breadcrumb={[{ label: 'Pay' }, { label: 'My payslips' }]}>
      <Notice error={error} />
      <DataTable rows={data} loading={loading} onRowClick={(p) => router.push(`/payslips/${p.id}`)} columns={[
        { key: 'month', title: 'Month', render: (m) => <span className="font-semibold text-ink">{monthLabel(m)}</span> },
        { key: 'gross', title: 'Gross', render: money }, { key: 'deductions', title: 'Deductions', render: money },
        { key: 'netPay', title: 'Net pay', render: money }, { key: 'run', title: 'Paid on', render: (r) => (r?.paidAt ? longDate(r.paidAt) : 'On its way') },
      ]} empty={<EmptyState icon={FileText} title="No payslips yet" description="They appear here when a payroll run is approved." />} />
    </Page>
  )
}

export default screen('self', 'My payslips', Payslips)
