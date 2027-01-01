'use client'

import { useMemo, useState } from 'react'
import { useRouter } from 'next/navigation'
import { ArrowUpRight, CreditCard, Trash2 } from 'lucide-react'
import { Button, ConfirmModal, EmptyState, Input, KPICard, KPICardsRowSkeleton, ListTable, PAYMENT_METHODS, Select, billingDate, billingToday, daysBetween } from '@webfudge/ui'
import { cumulativeSeries, ratioPercent } from '@webfudge/utils'
import { FilterModal, MoneyCell, NameCell, Notice, Page, RowMenu, TextCell, useSaid } from '../../components/shared'
import { invoicesApi, paymentsApi } from '../../lib/api'
import { billingService } from '../../lib/billing'
import { byMonth, isOpen, lastMonths, mainCurrency, moneyOf, monthName, shortMoney, sumOf, whoOf } from '../../lib/format'
import { useApi } from '../../lib/useApi'

const NO_FILTER = { when: '', from: '', to: '', customer: '', min: '', max: '' }
const WHEN = [{ value: 'month', label: 'This month' }, { value: 'last', label: 'Last month' }, { value: 'year', label: 'This financial year' }, { value: 'dates', label: 'Choose dates' }]
const currencyOf = (p) => p.invoice?.currency
const customerOf = (p) => (p.invoice ? whoOf(p.invoice) : 'Deleted invoice')
const many = (n, one, more = `${one}s`) => `${n} ${n === 1 ? one : more}`

/** [from, to] as dates; the financial year starts on 1 April. */
function rangeOf({ when, from, to }) {
  const today = billingToday()
  const [last, now] = lastMonths(2)
  if (when === 'month') return [`${now}-01`, `${now}-31`]
  if (when === 'last') return [`${last}-01`, `${last}-31`]
  if (when === 'year') return [`${Number(today.slice(0, 4)) - (today.slice(5, 7) < '04' ? 1 : 0)}-04-01`, '']
  return when === 'dates' ? [from, to] : ['', '']
}

/** Days from the invoice to its money, for payments whose invoice is known. */
const daysTaken = (p) => (p.invoice?.invoiceDate && p.paidOn ? Math.max(0, daysBetween(p.invoice.invoiceDate, p.paidOn)) : null)

function Kpis({ payments, invoices }) {
  const router = useRouter()
  const months = lastMonths(6)
  const [lastMonth, thisMonth] = months.slice(-2)
  const inMonth = (m) => payments.filter((p) => String(p.paidOn || '').startsWith(m))
  const now = inMonth(thisMonth)
  const open = invoices.filter(isOpen)
  const main = mainCurrency(payments.map((p) => ({ currency: currencyOf(p) })))
  const mine = payments.filter((p) => (currencyOf(p) || 'INR') === main)
  const perMonth = byMonth(mine, (p) => p.paidOn, (p) => p.amount)
  const trend = months.map((m) => perMonth[m] || 0)
  const before = sumOf(mine, (p) => p.amount) - trend.reduce((a, b) => a + b, 0)
  const waits = payments.map(daysTaken).filter((n) => n !== null)
  const wait = waits.length ? Math.round(waits.reduce((a, b) => a + b, 0) / waits.length) : null
  const quick = waits.filter((n) => n <= 15).length
  const all = moneyOf(payments, (p) => p.amount, currencyOf)
  const month = moneyOf(now, (p) => p.amount, currencyOf)
  const due = moneyOf(open, (i) => i.balanceDue)
  const got = sumOf(mine, (p) => p.amount)
  return (
    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
      <KPICard title="Received so far" value={all} valueTitle={all} subtitle={many(payments.length, 'payment')} trend={cumulativeSeries(trend).map((n) => n + before)} />
      <KPICard title="Received this month" value={month} valueTitle={month} subtitle={now.length ? many(now.length, 'payment') : `${moneyOf(inMonth(lastMonth), (p) => p.amount, currencyOf)} in ${monthName(lastMonth, true).split(' ')[0]}`} trend={trend} />
      <KPICard title="Still to be paid" value={due} valueTitle={due} subtitle={open.length ? `On ${many(open.length, 'invoice')}` : 'Everything is paid'} progress={ratioPercent(got, got + sumOf(open.filter((i) => (i.currency || 'INR') === main), (i) => i.balanceDue)) ?? 0} onClick={() => router.push('/invoices')} />
      <KPICard title="Usual time to get paid" value={wait === null ? 'Not known' : wait === 0 ? 'Same day' : many(wait, 'day')} subtitle={waits.length ? `${quick} of ${waits.length} within 15 days` : 'No invoice dates yet'} progress={ratioPercent(quick, waits.length) ?? 0} />
    </div>
  )
}

export default function PaymentsPage() {
  const router = useRouter()
  const { data, error, loading, reload } = useApi(async () => {
    const [payments, invoices] = await Promise.all([paymentsApi.all(), invoicesApi.all()])
    return { payments, invoices }
  }, [])
  const [method, setMethod] = useState('ALL')
  const [query, setQuery] = useState('')
  const [filter, setFilter] = useState(NO_FILTER)
  const [filtering, setFiltering] = useState(false)
  const [removing, setRemoving] = useState(null)
  const [note, say] = useSaid()
  const waiting = loading && !data
  const all = useMemo(() => data?.payments || [], [data])

  // The tabs count what the search and filter leave, so a number never promises more than the list shows.
  const found = useMemo(() => {
    const q = query.trim().toLowerCase()
    const [from, to] = rangeOf(filter)
    return all.filter((p) =>
      (!q || [p.reference, p.invoice?.invoiceNumber, customerOf(p), p.notes].join(' ').toLowerCase().includes(q))
      && (!from || p.paidOn >= from) && (!to || p.paidOn <= to)
      && (!filter.customer || customerOf(p) === filter.customer)
      && (!filter.min || Number(p.amount) >= Number(filter.min))
      && (!filter.max || Number(p.amount) <= Number(filter.max)))
  }, [all, query, filter])
  const rows = method === 'ALL' ? found : found.filter((p) => p.method === method)
  const used = Object.keys(PAYMENT_METHODS).filter((m) => m === method || all.some((p) => p.method === m))
  const customers = useMemo(() => [...new Set(all.map(customerOf))].sort((a, b) => a.localeCompare(b)).map((v) => ({ value: v, label: v })), [all])
  const filtered = Object.values(filter).some(Boolean)
  const clear = () => { setMethod('ALL'); setQuery(''); setFilter(NO_FILTER) }
  const open = (p) => p.invoice && router.push(`/invoices/${p.invoice.id}`)

  const columns = [
    { key: 'customer', label: 'Customer', fixed: true, width: 300, minWidth: 200, sortValue: customerOf, render: (_, p) => <NameCell title={customerOf(p)} subtitle={p.invoice?.invoiceNumber} /> },
    { key: 'paidOn', label: 'Paid on', width: 150, render: (v) => <TextCell>{billingDate(v)}</TextCell> },
    { key: 'method', label: 'How', width: 160, sortValue: (p) => PAYMENT_METHODS[p.method] || p.method, render: (v) => <TextCell>{PAYMENT_METHODS[v] || v}</TextCell> },
    { key: 'reference', label: 'Reference', width: 200, render: (v) => <TextCell>{v || 'None'}</TextCell> },
    { key: 'amount', label: 'Amount', width: 150, sortValue: (p) => Number(p.amount) || 0, render: (v, p) => <MoneyCell>{shortMoney(v, currencyOf(p))}</MoneyCell> },
    { key: 'total', label: 'Invoice total', width: 150, hidden: true, sortValue: (p) => Number(p.invoice?.total) || 0, render: (_, p) => <MoneyCell strong={false}>{p.invoice ? shortMoney(p.invoice.total, currencyOf(p)) : 'None'}</MoneyCell> },
    { key: 'left', label: 'Left to pay', width: 150, sortValue: (p) => Number(p.invoice?.balanceDue) || 0, render: (_, p) => <MoneyCell strong={false}>{Number(p.invoice?.balanceDue) > 0 ? shortMoney(p.invoice.balanceDue, currencyOf(p)) : 'Nothing'}</MoneyCell> },
    { key: 'days', label: 'Time taken', width: 140, hidden: true, sortValue: daysTaken, render: (_, p) => { const n = daysTaken(p); return <TextCell>{n === null ? 'Not known' : n ? many(n, 'day') : 'Same day'}</TextCell> } },
    { key: 'notes', label: 'Notes', width: 220, hidden: true, render: (v) => <span className="block truncate text-sm text-ink-2" title={v || undefined}>{v || 'None'}</span> },
    {
      key: 'actions', label: '', width: 90,
      render: (_, p) => (p.invoice ? (
        <RowMenu
          label={`More for the payment from ${customerOf(p)}`}
          items={[
            { label: 'Open invoice', icon: ArrowUpRight, onClick: () => open(p) },
            { label: 'Remove payment', icon: Trash2, danger: true, onClick: () => setRemoving(p) },
          ]}
        />
      ) : null),
    },
  ]

  return (
    <Page title="Payments" subtitle="Money you have received." breadcrumb={[{ label: 'Payments', href: '/payments' }]}>
      <Notice error={error} />
      {waiting ? <KPICardsRowSkeleton count={4} /> : all.length ? <Kpis payments={all} invoices={data.invoices} /> : null}
      <ListTable
        id="invoice.payments"
        columns={columns}
        rows={rows}
        loading={waiting}
        onRowClick={open}
        summary={rows.length ? <><span className="font-semibold tabular-nums text-ink">{moneyOf(rows, (p) => p.amount, currencyOf)}</span> received</> : null}
        toolbar={waiting || all.length ? {
          tabs: ['ALL', ...used].map((key) => ({ key, label: key === 'ALL' ? 'All' : PAYMENT_METHODS[key], badge: waiting ? '' : String(key === 'ALL' ? found.length : found.filter((p) => p.method === key).length) })),
          activeTab: method, onTabChange: setMethod,
          showSearch: true, searchQuery: query, onSearchChange: setQuery, searchPlaceholder: 'Search customer or reference',
          showFilter: true, onFilterClick: () => setFiltering(true),
          actions: filtered ? <Button variant="muted" size="sm" rounded="pill" onClick={() => setFilter(NO_FILTER)}>Clear filter</Button> : null,
        } : null}
        empty={all.length
          ? <EmptyState icon={CreditCard} title="No payments here" description="Nothing matches this tab, search and filter together." action={<Button variant="secondary" rounded="pill" onClick={clear}>Show all</Button>} />
          : <EmptyState icon={CreditCard} title="No payments yet" description="Open an invoice and choose Record payment when the money arrives." action={<Button rounded="pill" onClick={() => router.push('/invoices')}>See invoices</Button>} />}
      />
      {note}

      <FilterModal isOpen={filtering} onClose={() => setFiltering(false)} title="Filter payments" value={filter} none={NO_FILTER} onApply={setFilter}>
        {(f, set) => (
          <>
            <Select label="Paid" value={f.when} onChange={(when) => set({ when, from: '', to: '' })} options={WHEN} placeholder="Any time" allowEmpty menuPortal />
            {f.when === 'dates' ? (
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <Input label="From" type="date" value={f.from} max={f.to || undefined} onChange={(e) => set({ from: e.target.value })} />
                <Input label="To" type="date" value={f.to} min={f.from || undefined} onChange={(e) => set({ to: e.target.value })} />
              </div>
            ) : null}
            <Select label="Customer" value={f.customer} onChange={(customer) => set({ customer })} options={customers} placeholder="Anyone" allowEmpty menuPortal />
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <Input label="Amount from" type="number" min="0" step="0.01" value={f.min} onChange={(e) => set({ min: e.target.value })} />
              <Input label="Amount to" type="number" min="0" step="0.01" value={f.max} onChange={(e) => set({ max: e.target.value })} />
            </div>
          </>
        )}
      </FilterModal>
      <ConfirmModal
        isOpen={Boolean(removing)} onClose={() => setRemoving(null)} title="Remove this payment?" yes="Remove payment"
        text={removing ? `${shortMoney(removing.amount, currencyOf(removing))} from ${customerOf(removing)} goes back to what is still to be paid.` : ''}
        onYes={async () => { try { await billingService.removePayment(removing.invoice.id, removing.id); say('Payment removed.'); reload() } catch (e) { say(e) } }}
      />
    </Page>
  )
}
