'use client'

import Link from 'next/link'
import { paymentsApi } from '../../lib/api'
import { useApi } from '../../lib/useApi'
import { money, fmtDate } from '../../lib/format'
import { Page, PageHeader, Table, Empty, ErrorNote, Kpi } from '../../components/ui'

export default function PaymentsPage() {
  const { data, error, loading } = useApi(() => paymentsApi.list({ sort: 'paidOn:desc' }), [])
  const rows = data?.data || []
  const total = rows.reduce((s, p) => s + Number(p.amount || 0), 0)
  const columns = [
    { key: 'paidOn', label: 'Date', render: (r) => fmtDate(r.paidOn) },
    { key: 'invoice', label: 'Invoice', render: (r) => r.invoice ? <Link className="font-medium text-accent hover:underline" href={`/invoices/${r.invoice.id}`}>{r.invoice.invoiceNumber}</Link> : '—' },
    { key: 'method', label: 'Method', render: (r) => String(r.method).replace('_', ' ') },
    { key: 'reference', label: 'Reference' },
    { key: 'amount', label: 'Amount', align: 'right', render: (r) => money(r.amount, r.invoice?.currency) },
  ]
  return (
    <Page>
      <PageHeader title="Payments" subtitle="Every payment recorded against your invoices. Record new ones from an invoice." />
      <ErrorNote error={error} />
      <div className="mb-5 grid max-w-xs"><Kpi label="Collected (listed)" value={money(total)} /></div>
      {loading && !data ? <p className="text-sm text-ink-3">Loading…</p> : <Table columns={columns} rows={rows} empty={<Empty title="No payments yet" hint="Open an invoice and choose Record payment." />} />}
    </Page>
  )
}
