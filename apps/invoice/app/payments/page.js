'use client'

import { useMemo, useState } from 'react'
import { useRouter } from 'next/navigation'
import { CreditCard } from 'lucide-react'
import { Button, Card, EmptyState, PAYMENT_METHODS, Select, TabsWithActions, billingDate, billingToday } from '@webfudge/ui'
import { DataTable, MoneyCell, NameCell, Notice, Page, TextCell } from '../../components/shared'
import { paymentsApi } from '../../lib/api'
import { moneyOf, monthName, shortMoney, whoOf } from '../../lib/format'
import { useApi } from '../../lib/useApi'

const monthOf = (p) => String(p.paidOn || '').slice(0, 7)
const currencyOf = (p) => p.invoice?.currency

const COLUMNS = [
  { key: 'invoice', label: 'Customer', render: (i) => <NameCell title={i ? whoOf(i) : 'Deleted invoice'} subtitle={i?.invoiceNumber} /> },
  { key: 'paidOn', label: 'Paid on', render: (v) => <TextCell>{billingDate(v)}</TextCell> },
  { key: 'method', label: 'How', render: (v) => <TextCell>{PAYMENT_METHODS[v] || v}</TextCell> },
  { key: 'reference', label: 'Reference', render: (v) => <TextCell>{v || 'None'}</TextCell> },
  { key: 'amount', label: 'Amount', render: (v, p) => <MoneyCell>{shortMoney(v, currencyOf(p))}</MoneyCell> },
]

export default function PaymentsPage() {
  const router = useRouter()
  const { data, error, loading } = useApi(() => paymentsApi.all(), [])
  const [month, setMonth] = useState('')
  const [method, setMethod] = useState('ALL')
  const [query, setQuery] = useState('')
  const waiting = loading && !data
  const all = useMemo(() => data || [], [data])
  const months = useMemo(() => [...new Set([billingToday().slice(0, 7), ...all.map(monthOf)])].filter(Boolean).sort().reverse().map((m) => ({ value: m, label: monthName(m, true) })), [all])
  const q = query.trim().toLowerCase()
  const found = all.filter((p) => (!month || monthOf(p) === month) && (!q || [p.reference, p.invoice?.invoiceNumber, whoOf(p.invoice)].join(' ').toLowerCase().includes(q)))
  const rows = found.filter((p) => method === 'ALL' || p.method === method)
  const used = Object.keys(PAYMENT_METHODS).filter((m) => m === method || all.some((p) => p.method === m))

  return (
    <Page title="Payments" subtitle="Money you have received." breadcrumb={[{ label: 'Payments', href: '/payments' }]}>
      <Notice error={error} />
      {waiting || all.length ? (
        <>
          <Card>
            <div className="flex flex-wrap items-end justify-between gap-4">
              <div className="min-w-0">
                <p className="text-[13px] text-ink-2">Received {month ? `in ${monthName(month, true)}` : 'so far'}</p>
                <p className="mt-1 text-[32px] font-semibold leading-tight tracking-[-0.03em] tabular-nums text-ink">{waiting ? '' : moneyOf(rows, (p) => p.amount, currencyOf)}&nbsp;</p>
              </div>
              <Select containerClassName="w-52" label="Month" value={month} onChange={setMonth} options={months} placeholder="All months" menuPortal />
            </div>
          </Card>
          <TabsWithActions
            tabs={['ALL', ...used].map((key) => ({ key, label: key === 'ALL' ? 'All' : PAYMENT_METHODS[key], badge: waiting ? '' : String(key === 'ALL' ? found.length : found.filter((p) => p.method === key).length) }))}
            activeTab={method} onTabChange={setMethod}
            showSearch searchQuery={query} onSearchChange={setQuery} searchPlaceholder="Search customer or reference"
          />
        </>
      ) : null}
      <DataTable
        columns={COLUMNS} rows={rows} loading={waiting} onRowClick={(p) => p.invoice && router.push(`/invoices/${p.invoice.id}`)}
        empty={all.length
          ? <EmptyState icon={CreditCard} title="No payments here" description="Try another month or search." action={<Button variant="secondary" rounded="pill" onClick={() => { setMonth(''); setMethod('ALL'); setQuery('') }}>Show all</Button>} />
          : <EmptyState icon={CreditCard} title="No payments yet" description="Open an invoice and choose Record payment when the money arrives." action={<Button rounded="pill" onClick={() => router.push('/invoices')}>See invoices</Button>} />}
      />
    </Page>
  )
}
