'use client'

import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { EmptyState, KPICard } from '@webfudge/ui'
import { paymentsApi } from '../../lib/api'
import { useApi } from '../../lib/useApi'
import { money, fmtDate } from '../../lib/format'
import { DataTable, KpiRow, Notice, Page } from '../../components/shared'

export default function PaymentsPage() {
  const router = useRouter()
  const { data, error, loading } = useApi(() => paymentsApi.list({ sort: 'paidOn:desc' }), [])
  const rows = data?.data || []
  const total = rows.reduce((s, p) => s + Number(p.amount || 0), 0)
  const columns = [
    { key: 'paidOn', label: 'Date', render: (v) => fmtDate(v) },
    { key: 'invoice', label: 'Invoice', render: (_, r) => (r.invoice ? <Link className="font-semibold text-ink hover:text-accent" href={`/invoices/${r.invoice.id}`} onClick={(e) => e.stopPropagation()}>{r.invoice.invoiceNumber}</Link> : '—') },
    { key: 'method', label: 'Method', render: (v) => String(v || '').replace('_', ' ') },
    { key: 'reference', label: 'Reference', render: (v) => v || '—' },
    { key: 'amount', label: 'Amount', render: (v, r) => <span className="font-medium tabular-nums">{money(v, r.invoice?.currency)}</span> },
  ]
  return (
    <Page title="Payments" subtitle="Every payment recorded against your invoices. Record new ones from an invoice.">
      <Notice error={error} />
      <KpiRow>
        <KPICard title="Collected" value={money(total)} subtitle={`${rows.length} payments`} />
      </KpiRow>
      <DataTable
        columns={columns}
        rows={rows}
        loading={loading && !data}
        onRowClick={(r) => r.invoice && router.push(`/invoices/${r.invoice.id}`)}
        empty={<EmptyState title="No payments yet" description="Open an invoice and choose Record payment." />}
      />
    </Page>
  )
}
