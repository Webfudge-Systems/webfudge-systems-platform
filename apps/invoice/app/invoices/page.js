'use client'

import { useMemo, useState } from 'react'
import { useRouter } from 'next/navigation'
import { Button, EmptyState, TabsWithActions } from '@webfudge/ui'
import { invoicesApi } from '../../lib/api'
import { useApi } from '../../lib/useApi'
import { money, fmtDate, INVOICE_STATUS } from '../../lib/format'
import { DataTable, NameCell, Notice, Page, StatusBadge } from '../../components/shared'

const TABS = ['ALL', 'DRAFT', 'SENT', 'PARTIAL', 'OVERDUE', 'PAID', 'CANCELLED']
const today = () => new Date().toISOString().slice(0, 10)

// A sent invoice past its due date is overdue even if nobody has opened it since.
const effective = (r, t) => (['SENT', 'PARTIAL'].includes(r.status) && r.dueDate && r.dueDate < t && Number(r.balanceDue) > 0 ? 'OVERDUE' : r.status)

export default function InvoicesPage() {
  const router = useRouter()
  const { data, error, loading } = useApi(() => invoicesApi.list({ sort: 'invoiceDate:desc', 'pagination[pageSize]': 500 }), [])
  const [tab, setTab] = useState('ALL')
  const [q, setQ] = useState('')

  const all = useMemo(() => {
    const t = today()
    return (data?.data || []).map((r) => ({ ...r, effective: effective(r, t) }))
  }, [data])
  const counts = useMemo(() => Object.fromEntries(TABS.map((t) => [t, t === 'ALL' ? all.length : all.filter((r) => r.effective === t).length])), [all])
  const rows = useMemo(() => {
    const s = q.trim().toLowerCase()
    return all.filter((r) => (tab === 'ALL' || r.effective === tab) && (!s || `${r.invoiceNumber} ${r.billToName} ${r.billToCompany}`.toLowerCase().includes(s)))
  }, [all, tab, q])

  const columns = [
    { key: 'invoiceNumber', label: 'Invoice', render: (_, r) => <NameCell title={r.invoiceNumber} subtitle={r.documentType && r.documentType !== 'INVOICE' ? String(r.documentType).replace('_', ' ').toLowerCase() : r.billToEmail} /> },
    { key: 'billTo', label: 'Customer', render: (_, r) => r.billToCompany || r.billToName || '—' },
    { key: 'invoiceDate', label: 'Date', render: (v) => fmtDate(v) },
    { key: 'dueDate', label: 'Due', render: (v) => fmtDate(v) },
    { key: 'status', label: 'Status', render: (_, r) => <StatusBadge status={r.effective} /> },
    { key: 'total', label: 'Total', render: (v, r) => <span className="font-medium tabular-nums">{money(v, r.currency)}</span> },
    { key: 'balanceDue', label: 'Balance', render: (v, r) => <span className="tabular-nums">{money(v, r.currency)}</span> },
  ]

  return (
    <Page title="Invoices" subtitle="Create, send and track invoices.">
      <Notice error={error} />
      <TabsWithActions
        variant="pill"
        tabs={TABS.map((t) => ({ key: t, label: t === 'ALL' ? 'All' : INVOICE_STATUS[t][0], badge: counts[t] }))}
        activeTab={tab}
        onTabChange={setTab}
        showSearch
        searchQuery={q}
        onSearchChange={setQ}
        searchPlaceholder="Search number or customer"
        showAdd
        addHref="/invoices/new"
        addTitle="New invoice"
      />
      <DataTable
        columns={columns}
        rows={rows}
        loading={loading && !data}
        onRowClick={(r) => router.push(`/invoices/${r.id}`)}
        empty={<EmptyState title="No invoices here" description="Create your first invoice and it will show up in this list." action={<Button rounded="pill" onClick={() => router.push('/invoices/new')}>New invoice</Button>} />}
      />
    </Page>
  )
}
