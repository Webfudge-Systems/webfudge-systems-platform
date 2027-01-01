'use client'

import { useMemo, useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useAuth } from '@webfudge/auth'
import { Button, CardSkeleton, EmptyState, FudgeAssistantPage, HomeModeToggle, INVOICE_STATUS, KPICard, KPICardsRowSkeleton, SegmentedControl, Table, TableSkeleton, useHomeMode } from '@webfudge/ui'
import { Plus } from 'lucide-react'
import { DescribeInvoice, DesignCard, MoneyChart, Reminders, StartCard } from '../components/home'
import { useInvoiceList } from '../components/invoiceList'
import { Notice, Page } from '../components/shared'
import { invoicesApi, paymentsApi, reportsApi } from '../lib/api'
import { billingService } from '../lib/billing'
import { byMonth, isLate, isOpen, lastMonths, mainCurrency, moneyOf, shortMoney, statusOf } from '../lib/format'
import { invoiceCan } from '../lib/roles'
import { useApi } from '../lib/useApi'
import { useInvoiceRole } from '../lib/useInvoiceRole'

const STATUSES = ['ALL', 'DRAFT', 'SENT', 'OVERDUE', 'PAID']

function greeting() {
  const h = new Date().getHours()
  return h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening'
}

/** Only when last month has something real to compare with. */
function change(now, before) {
  if (!before) return {}
  const pct = Math.round(((now - before) / before) * 100)
  return { change: pct ? `${pct > 0 ? '+' : ''}${pct}%` : 'Same', changeType: pct < 0 ? 'decrease' : 'increase', changeLabel: pct ? 'vs last month' : 'as last month' }
}

function Dashboard({ data, list }) {
  const router = useRouter()
  const { invoices, payments, summary, settings } = data
  const [status, setStatus] = useState('ALL')
  const currency = mainCurrency(invoices, settings.data.defaultCurrency || 'INR')
  const [lastMonth, thisMonth] = lastMonths(2)
  const payCurrency = (p) => p.invoice?.currency || 'INR'

  // People who may not open Payments still get the monthly totals from the report.
  const received = useMemo(() => (payments
    ? byMonth(payments.filter((p) => payCurrency(p) === currency), (p) => p.paidOn, (p) => p.amount)
    : Object.fromEntries((summary?.months || []).map((m) => [m.month, m.collected]))), [payments, summary, currency])
  const paidNow = payments ? moneyOf(payments.filter((p) => String(p.paidOn).startsWith(thisMonth)), (p) => p.amount, payCurrency) : shortMoney(received[thisMonth], currency)
  const open = invoices.filter(isOpen)
  const late = open.filter(isLate)
  const due = moneyOf(open, (i) => i.balanceDue)
  const overdue = moneyOf(late, (i) => i.balanceDue)
  const many = (n) => `${n} ${n === 1 ? 'invoice' : 'invoices'}`
  const rows = invoices.filter((i) => status === 'ALL' || statusOf(i) === status).slice(0, 6)

  return (
    <>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <KPICard title="Paid this month" value={paidNow} valueTitle={paidNow} subtitle={received[thisMonth] ? 'Since the 1st' : 'Nothing yet'} {...change(received[thisMonth] || 0, received[lastMonth])} onClick={() => router.push(list.canPay ? '/payments' : '/invoices?status=paid')} />
        <KPICard title="Still to be paid" value={due} valueTitle={due} subtitle={many(open.length)} onClick={() => router.push('/invoices')} />
        <KPICard title="Overdue" value={overdue} valueTitle={overdue} subtitle={late.length ? many(late.length) : 'Nobody is late'} onClick={() => router.push('/invoices?status=overdue')} />
      </div>

      <div className="grid grid-cols-1 items-start gap-6 xl:grid-cols-3">
        <div className="space-y-6 xl:col-span-2">
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            <MoneyChart invoices={invoices} received={received} currency={currency} />
            <Reminders invoices={invoices} canWrite={list.canWrite} onRemind={list.remind} onOpen={list.open} />
          </div>
          <div className="overflow-hidden rounded-card bg-white shadow-card">
            <div className="flex flex-wrap items-center gap-3 px-6 py-4">
              <h2 className="mr-auto text-base font-semibold text-ink">Newest invoices</h2>
              <SegmentedControl options={STATUSES.map((value) => ({ value, label: value === 'ALL' ? 'All' : INVOICE_STATUS[value][0] }))} value={status} onChange={setStatus} aria-label="Status" />
              <Link href={status === 'ALL' ? '/invoices' : `/invoices?status=${status.toLowerCase()}`}><Button variant="secondary" size="sm" rounded="pill">See all</Button></Link>
            </div>
            {rows.length ? <Table key={status} columns={list.columns.filter((c) => !c.hidden && !['balanceDue', 'invoiceDate'].includes(c.key)).map(({ width, minWidth, ...c }) => c)} data={rows} keyField="id" variant="modernEmbedded" onRowClick={list.open} /> : <EmptyState title="Nothing here" description="No invoices with this status." />}
          </div>
        </div>
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2 xl:grid-cols-1">
          {list.canWrite ? <DescribeInvoice /> : null}
          <DesignCard invoice={invoices[0]} settings={settings.data} canEdit={settings.canEdit} />
        </div>
      </div>
    </>
  )
}

export default function HomePage() {
  const { user } = useAuth()
  const { role } = useInvoiceRole()
  const { mode, setMode, available } = useHomeMode()
  const canPay = invoiceCan(role, 'payments')
  const { data, error, reload } = useApi(async () => {
    const [invoices, settings, payments, summary] = await Promise.all([
      invoicesApi.all({ sort: 'createdAt:desc' }),
      billingService.settings(),
      canPay ? paymentsApi.all().catch(() => null) : null,
      reportsApi.summary().catch(() => null),
    ])
    const customers = invoices.length ? null : await billingService.customers().catch(() => null)
    return { invoices, settings, payments, summary, hasCustomers: Boolean(customers?.data.length) }
  }, [canPay])
  const list = useInvoiceList({ reload })

  const name = user?.firstName || user?.username
  const title = name ? `${greeting()}, ${name}` : greeting()
  const toggle = <HomeModeToggle mode={mode} onChange={setMode} available={available} />
  if (mode === 'ai') {
    return <Page title={title} subtitle="Ask Fudge Nexa about your billing." actions={toggle}><FudgeAssistantPage app="invoice" /></Page>
  }

  const fresh = data && !data.invoices.length
  return (
    <Page
      title={title}
      actions={<>{toggle}{list.canWrite && !fresh ? <Link href="/invoices/new"><Button rounded="pill"><Plus className="mr-1.5 h-4 w-4" aria-hidden />New invoice</Button></Link> : null}</>}
    >
      <Notice error={error} />
      {data ? (
        fresh ? <StartCard settings={data.settings.data} canSettings={data.settings.canEdit} hasCustomers={data.hasCustomers} /> : <Dashboard data={data} list={list} />
      ) : error ? <Button variant="secondary" rounded="pill" onClick={reload}>Try again</Button> : (
        <>
          <KPICardsRowSkeleton count={3} />
          <div className="grid grid-cols-1 gap-6 xl:grid-cols-3"><CardSkeleton lines={5} /><CardSkeleton lines={5} /><CardSkeleton lines={5} /></div>
          <TableSkeleton card rows={5} columns={5} />
        </>
      )}
      {list.dialogs}
    </Page>
  )
}
