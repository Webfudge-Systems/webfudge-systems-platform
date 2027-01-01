'use client'

import { Suspense, useMemo, useState } from 'react'
import Link from 'next/link'
import { useRouter, useSearchParams } from 'next/navigation'
import { Button, EmptyState, INVOICE_KINDS, INVOICE_STATUS, Input, KPICard, KPICardsRowSkeleton, ListTable, Select } from '@webfudge/ui'
import { ratioPercent } from '@webfudge/utils'
import { FileText, Plus } from 'lucide-react'
import { useInvoiceList } from '../../components/invoiceList'
import { DataTable, FilterModal, Notice, Page, WhenField } from '../../components/shared'
import { invoicesApi } from '../../lib/api'
import { byMonth, isLate, isLive, isOpen, lastMonths, mainCurrency, many, moneyOf, monthName, rangeOf, statusOf, sumOf, whoOf } from '../../lib/format'
import { useApi } from '../../lib/useApi'

const TABS = ['ALL', 'DRAFT', 'SENT', 'OVERDUE', 'PARTIAL', 'PAID']
const NO_FILTER = { when: '', from: '', to: '', customer: '', type: '', owes: '', min: '', max: '' }
const OWES = [{ value: 'yes', label: 'Still to be paid' }, { value: 'no', label: 'Nothing to pay' }]
const KINDS = Object.entries(INVOICE_KINDS).map(([value, label]) => ({ value, label }))

function Kpis({ invoices, onPick }) {
  const months = lastMonths(6)
  const [lastMonth, thisMonth] = months.slice(-2)
  const live = invoices.filter(isLive)
  const open = live.filter(isOpen)
  const late = live.filter(isLate)
  const main = mainCurrency(live)
  const mine = live.filter((i) => (i.currency || 'INR') === main)
  const dated = (m) => live.filter((i) => String(i.invoiceDate || '').startsWith(m))
  const now = dated(thisMonth)
  const perMonth = byMonth(mine, (i) => i.invoiceDate, (i) => i.total)
  const total = sumOf(mine, (i) => i.total)
  const left = sumOf(mine.filter(isOpen), (i) => i.balanceDue)
  const billed = moneyOf(live, (i) => i.total)
  const month = moneyOf(now, (i) => i.total)
  const due = moneyOf(open, (i) => i.balanceDue)
  const overdue = moneyOf(late, (i) => i.balanceDue)
  return (
    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
      <KPICard title="Billed in total" value={billed} valueTitle={billed} subtitle={live.length ? `${ratioPercent(total - left, total) ?? 0}% is paid` : 'Nothing billed yet'} progress={ratioPercent(total - left, total) ?? 0} onClick={() => onPick({})} />
      <KPICard title="Billed this month" value={month} valueTitle={month} subtitle={now.length ? many(now.length, 'invoice') : `${moneyOf(dated(lastMonth), (i) => i.total)} in ${monthName(lastMonth, true).split(' ')[0]}`} trend={months.map((m) => perMonth[m] || 0)} onClick={() => onPick({ when: 'month' })} />
      <KPICard title="Still to be paid" value={due} valueTitle={due} subtitle={open.length ? `On ${many(open.length, 'invoice')}` : 'Everything is paid'} progress={ratioPercent(open.length, live.length) ?? 0} onClick={() => onPick({ owes: 'yes' })} />
      <KPICard title="Overdue" value={overdue} valueTitle={overdue} subtitle={late.length ? many(late.length, 'invoice') : 'Nobody is late'} progress={ratioPercent(late.length, live.length) ?? 0} onClick={() => onPick({}, 'OVERDUE')} />
    </div>
  )
}

function Invoices() {
  const router = useRouter()
  const wanted = String(useSearchParams().get('status') || '').toUpperCase()
  const { data, error, loading, reload } = useApi(() => invoicesApi.all(), [])
  const [tab, setTab] = useState(TABS.includes(wanted) ? wanted : 'ALL')
  const [query, setQuery] = useState('')
  const [filter, setFilter] = useState(NO_FILTER)
  const [filtering, setFiltering] = useState(false)
  const list = useInvoiceList({ reload })
  const waiting = loading && !data

  // The tabs count what the search and filter leave, so a number never promises more than the list shows.
  const found = useMemo(() => {
    const q = query.trim().toLowerCase()
    const [from, to] = rangeOf(filter)
    return (data || []).filter((i) =>
      (!q || [i.invoiceNumber, i.billToName, i.billToCompany, i.billToEmail].join(' ').toLowerCase().includes(q))
      && (!filter.type || (i.documentType || 'INVOICE') === filter.type)
      && (!from || i.invoiceDate >= from) && (!to || i.invoiceDate <= to)
      && (!filter.customer || whoOf(i) === filter.customer)
      && (!filter.owes || (filter.owes === 'yes') === isOpen(i))
      && (!filter.min || Number(i.total) >= Number(filter.min))
      && (!filter.max || Number(i.total) <= Number(filter.max)))
  }, [data, query, filter])
  const rows = tab === 'ALL' ? found : found.filter((i) => statusOf(i) === tab)
  const filtered = Object.values(filter).some(Boolean)
  const customers = useMemo(() => [...new Set((data || []).map(whoOf))].sort((a, b) => a.localeCompare(b)).map((v) => ({ value: v, label: v })), [data])
  const pick = (patch, status = 'ALL') => { setQuery(''); setFilter({ ...NO_FILTER, ...patch }); setTab(status) }
  const clear = () => pick({})

  return (
    <Page
      title="Invoices"
      subtitle="Everything you have billed, and what is still to be paid."
      breadcrumb={[{ label: 'Invoices', href: '/invoices' }]}
      actions={list.canWrite ? <Link href="/invoices/new"><Button rounded="pill"><Plus className="mr-1.5 h-4 w-4" aria-hidden />New invoice</Button></Link> : null}
    >
      <Notice error={error} />
      {waiting ? <KPICardsRowSkeleton count={4} /> : data?.length ? <Kpis invoices={data} onPick={pick} /> : null}
      <ListTable
        id="invoice.invoices"
        columns={list.columns}
        rows={rows}
        loading={waiting}
        onRowClick={list.open}
        summary={rows.some(isLive) ? <><span className="font-semibold tabular-nums text-ink">{moneyOf(rows.filter(isLive), (i) => i.total)}</span> billed</> : null}
        toolbar={{
          tabs: TABS.map((key) => ({ key, label: key === 'ALL' ? 'All' : INVOICE_STATUS[key][0], badge: waiting ? '' : String(key === 'ALL' ? found.length : found.filter((i) => statusOf(i) === key).length) })),
          activeTab: tab, onTabChange: setTab,
          showSearch: true, searchQuery: query, onSearchChange: setQuery, searchPlaceholder: 'Search number or customer',
          showFilter: true, onFilterClick: () => setFiltering(true),
          actions: filtered ? <Button variant="muted" size="sm" rounded="pill" onClick={() => setFilter(NO_FILTER)}>Clear filter</Button> : null,
        }}
        empty={data?.length
          ? <EmptyState icon={FileText} title="No invoices here" description="Nothing matches this tab, search and filter together." action={<Button variant="secondary" rounded="pill" onClick={clear}>Show all</Button>} />
          : <EmptyState icon={FileText} title="No invoices yet" description="Make your first one. It takes about a minute." action={list.canWrite ? <Button rounded="pill" onClick={() => router.push('/invoices/new')}>New invoice</Button> : null} />}
      />
      {list.dialogs}

      <FilterModal isOpen={filtering} onClose={() => setFiltering(false)} title="Filter invoices" value={filter} none={NO_FILTER} onApply={setFilter}>
        {(f, set) => (
          <>
            <WhenField label="Dated" value={f} set={set} />
            <Select label="Customer" value={f.customer} onChange={(customer) => set({ customer })} options={customers} placeholder="Anyone" allowEmpty menuPortal />
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <Select label="Type" value={f.type} onChange={(type) => set({ type })} options={KINDS} placeholder="Any type" allowEmpty menuPortal />
              <Select label="Money" value={f.owes} onChange={(owes) => set({ owes })} options={OWES} placeholder="Paid or not" allowEmpty menuPortal />
              <Input label="Total from" type="number" min="0" step="0.01" value={f.min} onChange={(e) => set({ min: e.target.value })} />
              <Input label="Total to" type="number" min="0" step="0.01" value={f.max} onChange={(e) => set({ max: e.target.value })} />
            </div>
          </>
        )}
      </FilterModal>
    </Page>
  )
}

export default function InvoicesPage() {
  return <Suspense fallback={<Page title="Invoices"><DataTable columns={TABS} loading /></Page>}><Invoices /></Suspense>
}
