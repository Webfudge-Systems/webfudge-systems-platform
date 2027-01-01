'use client'

import { Suspense, useMemo, useState } from 'react'
import Link from 'next/link'
import { useRouter, useSearchParams } from 'next/navigation'
import { Button, EmptyState, INVOICE_KINDS, INVOICE_STATUS, Input, Modal, Select, TabsWithActions } from '@webfudge/ui'
import { FileText, Filter, Plus } from 'lucide-react'
import { useInvoiceList } from '../../components/invoiceList'
import { DataTable, Notice, Page } from '../../components/shared'
import { invoicesApi } from '../../lib/api'
import { statusOf } from '../../lib/format'
import { useApi } from '../../lib/useApi'

const TABS = ['ALL', 'DRAFT', 'SENT', 'OVERDUE', 'PARTIAL', 'PAID']
const NO_FILTER = { type: '', from: '', to: '' }
const KINDS = Object.entries(INVOICE_KINDS).map(([value, label]) => ({ value, label }))

function Invoices() {
  const router = useRouter()
  const wanted = String(useSearchParams().get('status') || '').toUpperCase()
  const { data, error, loading, reload } = useApi(() => invoicesApi.all(), [])
  const [tab, setTab] = useState(TABS.includes(wanted) ? wanted : 'ALL')
  const [query, setQuery] = useState('')
  const [filter, setFilter] = useState(NO_FILTER)
  const [picking, setPicking] = useState(null)
  const list = useInvoiceList({ reload })
  const waiting = loading && !data

  // The tabs count what the search and filter leave, so a number never promises more than the list shows.
  const found = useMemo(() => {
    const q = query.trim().toLowerCase()
    return (data || []).filter((i) =>
      (!q || [i.invoiceNumber, i.billToName, i.billToCompany, i.billToEmail].join(' ').toLowerCase().includes(q))
      && (!filter.type || (i.documentType || 'INVOICE') === filter.type)
      && (!filter.from || i.invoiceDate >= filter.from)
      && (!filter.to || i.invoiceDate <= filter.to))
  }, [data, query, filter])
  const rows = tab === 'ALL' ? found : found.filter((i) => statusOf(i) === tab)
  const filtered = Object.values(filter).some(Boolean)
  const clear = () => { setQuery(''); setFilter(NO_FILTER); setTab('ALL') }

  return (
    <Page
      title="Invoices"
      subtitle="Everything you have billed, and what is still to be paid."
      breadcrumb={[{ label: 'Invoices', href: '/invoices' }]}
      actions={list.canWrite ? <Link href="/invoices/new"><Button rounded="pill"><Plus className="mr-1.5 h-4 w-4" aria-hidden />New invoice</Button></Link> : null}
    >
      <Notice error={error} />
      <TabsWithActions
        tabs={TABS.map((key) => ({ key, label: key === 'ALL' ? 'All' : INVOICE_STATUS[key][0], badge: waiting ? '' : String(key === 'ALL' ? found.length : found.filter((i) => statusOf(i) === key).length) }))}
        activeTab={tab}
        onTabChange={setTab}
        showSearch
        searchQuery={query}
        onSearchChange={setQuery}
        searchPlaceholder="Search number or customer"
        showFilter
        onFilterClick={() => setPicking(filter)}
        filterTitle="Filter"
        actions={filtered ? <Button variant="muted" size="sm" rounded="pill" onClick={() => setFilter(NO_FILTER)}>Clear filter</Button> : null}
      />
      <DataTable
        columns={list.columns}
        rows={rows}
        loading={waiting}
        onRowClick={list.open}
        empty={data?.length
          ? <EmptyState icon={FileText} title="No invoices here" description="Nothing matches this tab, search and filter together." action={<Button variant="secondary" rounded="pill" onClick={clear}>Show all</Button>} />
          : <EmptyState icon={FileText} title="No invoices yet" description="Make your first one. It takes about a minute." action={list.canWrite ? <Button rounded="pill" onClick={() => router.push('/invoices/new')}>New invoice</Button> : null} />}
      />
      {list.dialogs}

      <Modal isOpen={Boolean(picking)} onClose={() => setPicking(null)} title="Filter invoices" icon={Filter}>
        <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); setFilter(picking); setPicking(null) }}>
          <Select label="Type" value={picking?.type || ''} onChange={(type) => setPicking((f) => ({ ...f, type }))} options={KINDS} placeholder="Any type" allowEmpty menuPortal />
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Input label="Dated from" type="date" value={picking?.from || ''} max={picking?.to || undefined} onChange={(e) => setPicking((f) => ({ ...f, from: e.target.value }))} />
            <Input label="Dated to" type="date" value={picking?.to || ''} min={picking?.from || undefined} onChange={(e) => setPicking((f) => ({ ...f, to: e.target.value }))} />
          </div>
          <Modal.Footer>
            <Button type="button" variant="ghost" rounded="pill" className="mr-auto" onClick={() => { setFilter(NO_FILTER); setPicking(null) }}>Clear all</Button>
            <Button type="button" variant="secondary" rounded="pill" onClick={() => setPicking(null)}>Cancel</Button>
            <Button type="submit" rounded="pill">Apply</Button>
          </Modal.Footer>
        </form>
      </Modal>
    </Page>
  )
}

export default function InvoicesPage() {
  return <Suspense fallback={<Page title="Invoices"><DataTable columns={TABS} loading /></Page>}><Invoices /></Suspense>
}
