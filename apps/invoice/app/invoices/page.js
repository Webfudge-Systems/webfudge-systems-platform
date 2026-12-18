'use client'

import { useMemo, useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { Plus, Search } from 'lucide-react'
import { invoicesApi } from '../../lib/api'
import { useApi } from '../../lib/useApi'
import { money, fmtDate, STATUS_LABEL } from '../../lib/format'
import { Page, PageHeader, Button, Table, Empty, ErrorNote, StatusPill, inputCls } from '../../components/ui'

const TABS = ['ALL', 'DRAFT', 'SENT', 'PARTIAL', 'OVERDUE', 'PAID', 'CANCELLED']

export default function InvoicesPage() {
  const router = useRouter()
  const { data, error, loading } = useApi(() => invoicesApi.list({ sort: 'invoiceDate:desc', 'pagination[pageSize]': 500 }), [])
  const [tab, setTab] = useState('ALL')
  const [q, setQ] = useState('')
  const today = new Date().toISOString().slice(0, 10)

  const rows = useMemo(() => {
    const s = q.trim().toLowerCase()
    return (data?.data || []).filter((r) => {
      // A sent invoice past its due date is overdue even if nobody has opened it since.
      const eff = ['SENT', 'PARTIAL'].includes(r.status) && r.dueDate && r.dueDate < today && Number(r.balanceDue) > 0 ? 'OVERDUE' : r.status
      return (tab === 'ALL' || eff === tab) && (!s || `${r.invoiceNumber} ${r.billToName} ${r.billToCompany}`.toLowerCase().includes(s))
    })
  }, [data, tab, q, today])

  const columns = [
    { key: 'invoiceNumber', label: 'Number', render: (r) => <Link href={`/invoices/${r.id}`} className="font-medium text-accent hover:underline" onClick={(e) => e.stopPropagation()}>{r.invoiceNumber}</Link> },
    { key: 'billTo', label: 'Customer', render: (r) => r.billToCompany || r.billToName || '—' },
    { key: 'invoiceDate', label: 'Date', render: (r) => fmtDate(r.invoiceDate) },
    { key: 'dueDate', label: 'Due', render: (r) => fmtDate(r.dueDate) },
    { key: 'status', label: 'Status', render: (r) => <StatusPill status={r.status} /> },
    { key: 'total', label: 'Total', align: 'right', render: (r) => money(r.total, r.currency) },
    { key: 'balanceDue', label: 'Balance', align: 'right', render: (r) => money(r.balanceDue, r.currency) },
  ]
  return (
    <Page>
      <PageHeader title="Invoices" subtitle="Create, send and track invoices." actions={<Button onClick={() => router.push('/invoices/new')}><Plus className="h-4 w-4" />New invoice</Button>} />
      <ErrorNote error={error} />
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <div className="flex flex-wrap gap-1" role="tablist">
          {TABS.map((t) => <button key={t} role="tab" aria-selected={tab === t} onClick={() => setTab(t)} className={`rounded-full px-3 py-1 text-sm ${tab === t ? 'bg-accent text-white' : 'text-ink-2 hover:bg-canvas-2 dark:hover:bg-neutral-800'}`}>{t === 'ALL' ? 'All' : STATUS_LABEL[t]}</button>)}
        </div>
        <div className="relative ml-auto w-full max-w-xs"><Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-ink-3" /><input className={`${inputCls} pl-9`} placeholder="Search number or customer…" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search invoices" /></div>
      </div>
      {loading && !data ? <p className="text-sm text-ink-3">Loading…</p> : (
        <Table columns={columns} rows={rows} onRowClick={(r) => router.push(`/invoices/${r.id}`)}
          empty={<Empty title="No invoices here" hint="Create your first invoice and it will show up in this list." action={<Button onClick={() => router.push('/invoices/new')}>New invoice</Button>} />} />
      )}
    </Page>
  )
}
