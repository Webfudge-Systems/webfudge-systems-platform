'use client'

import { useMemo } from 'react'
import Link from 'next/link'
import { BarChart3 } from 'lucide-react'
import { Button, Card, CardSkeleton, DashboardProgressRow, EmptyState, KPICardsRowSkeleton, Table, draftFromInvoice, draftTotals } from '@webfudge/ui'
import { MoneyChart } from '../../components/home'
import { CardHead, MoneyCell, Notice, Page, TextCell } from '../../components/shared'
import { invoicesApi, paymentsApi } from '../../lib/api'
import { byMonth, daysLate, isLive, isOpen, lastMonths, mainCurrency, monthName, shortMoney, sumOf, whoOf } from '../../lib/format'
import { useApi } from '../../lib/useApi'

const AGES = [
  { label: 'Not due yet', test: (d) => d <= 0 },
  { label: '1 to 30 days late', test: (d) => d >= 1 && d <= 30 },
  { label: '31 to 60 days late', test: (d) => d >= 31 && d <= 60 },
  { label: 'Over 60 days late', test: (d) => d > 60 },
]
// Proforma invoices and receipts carry no tax of their own; a credit note takes tax back.
const TAX_SIGN = { INVOICE: 1, CREDIT_NOTE: -1 }

function report(invoices, payments) {
  const currency = mainCurrency(invoices)
  const mine = invoices.filter((i) => (i.currency || 'INR') === currency)
  const open = mine.filter(isOpen)
  const owes = {}
  for (const i of open) owes[whoOf(i)] = { total: (owes[whoOf(i)]?.total || 0) + Number(i.balanceDue), count: (owes[whoOf(i)]?.count || 0) + 1 }
  const tax = {}
  for (const i of mine) {
    const sign = TAX_SIGN[i.documentType || 'INVOICE']
    if (!sign || ['DRAFT', 'CANCELLED'].includes(i.status) || !i.invoiceDate) continue
    const t = draftTotals(draftFromInvoice(i))
    const m = i.invoiceDate.slice(0, 7)
    const row = tax[m] || { id: m, net: 0, tax: 0, total: 0 }
    tax[m] = { id: m, net: row.net + sign * (t.subtotal - t.discount), tax: row.tax + sign * t.tax, total: row.total + sign * t.total }
  }
  const year = lastMonths(12)
  return {
    currency,
    others: invoices.length - mine.length,
    invoices: mine,
    received: byMonth(payments.filter((p) => (p.invoice?.currency || 'INR') === currency), (p) => p.paidOn, (p) => p.amount),
    billed: sumOf(mine.filter((i) => isLive(i) && year.includes(String(i.invoiceDate).slice(0, 7))), (i) => i.total),
    owed: sumOf(open, (i) => i.balanceDue),
    owes: Object.entries(owes).map(([name, v]) => ({ name, ...v })).sort((a, b) => b.total - a.total),
    ages: AGES.map((a) => { const list = open.filter((i) => a.test(daysLate(i))); return { label: a.label, count: list.length, total: sumOf(list, (i) => i.balanceDue) } }),
    tax: year.slice().reverse().map((m) => tax[m]).filter(Boolean),
    year,
  }
}

const many = (n) => `${n} ${n === 1 ? 'invoice' : 'invoices'}`

export default function ReportsPage() {
  const { data, error } = useApi(async () => {
    const [invoices, payments] = await Promise.all([invoicesApi.all(), paymentsApi.all()])
    return { invoices, payments }
  }, [])
  const r = useMemo(() => (data ? report(data.invoices, data.payments) : null), [data])
  const money = (v) => shortMoney(Math.round(v || 0), r.currency)
  const figures = r ? [['Invoiced', r.billed], ['Received', r.year.reduce((n, m) => n + (r.received[m] || 0), 0)], ['Tax on invoices', sumOf(r.tax, (t) => t.tax)], ['Still to be paid', r.owed]] : []

  return (
    <Page title="Reports" subtitle="The last 12 months of billing." breadcrumb={[{ label: 'Reports', href: '/reports' }]}>
      <Notice error={error} />
      {!r ? (error ? null : <><KPICardsRowSkeleton /><div className="grid grid-cols-1 gap-6 lg:grid-cols-2"><CardSkeleton lines={6} /><CardSkeleton lines={6} /></div></>) : !data.invoices.length ? (
        <Card><EmptyState icon={BarChart3} title="Nothing to report yet" description="Your numbers show up here after the first invoice." action={<Link href="/invoices/new"><Button rounded="pill">New invoice</Button></Link>} /></Card>
      ) : (
        <>
          {r.others ? <Notice>{`These numbers are in ${r.currency}. ${many(r.others)} in other currencies ${r.others === 1 ? 'is' : 'are'} not counted.`}</Notice> : null}
          <Card>
            <dl className="grid grid-cols-2 gap-6 lg:grid-cols-4">
              {figures.map(([label, v]) => (
                <div key={label} className="min-w-0">
                  <dt className="text-[13px] text-ink-2">{label}</dt>
                  <dd className="mt-1 truncate text-[28px] font-semibold leading-tight tracking-[-0.02em] tabular-nums text-ink" title={money(v)}>{money(v)}</dd>
                </div>
              ))}
            </dl>
          </Card>
          <MoneyChart invoices={r.invoices} received={r.received} currency={r.currency} months={12} className="h-64" />
          <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-2">
            <Card>
              <CardHead title="Who owes the most" />
              {r.owes.length ? (
                <div className="space-y-5">
                  {r.owes.slice(0, 5).map((o, n) => <DashboardProgressRow key={o.name} label={o.name} meta={many(o.count)} pill={money(o.total)} avatarFallback={o.name.charAt(0).toUpperCase()} percent={(o.total / r.owes[0].total) * 100} highlight={n === 0} />)}
                </div>
              ) : <p className="text-sm text-ink-2">Everyone has paid.</p>}
            </Card>
            <Card>
              <CardHead title="How late is the money" />
              <ul className="divide-y divide-line">
                {r.ages.map((a, n) => (
                  <li key={a.label} className="flex items-center justify-between gap-4 py-3.5 first:pt-0 last:pb-0">
                    <div>
                      <p className="text-sm font-medium text-ink">{a.label}</p>
                      <p className="text-xs text-ink-2">{a.count ? many(a.count) : 'None'}</p>
                    </div>
                    <span className={`text-[15px] font-semibold tabular-nums ${a.total && n > 1 ? 'text-rose-ink' : 'text-ink'}`}>{money(a.total)}</span>
                  </li>
                ))}
              </ul>
            </Card>
          </div>
          {r.tax.length ? (
            <div className="overflow-hidden rounded-card bg-white shadow-card">
              <div className="px-6 pb-2 pt-5">
                <h2 className="text-base font-semibold text-ink">Tax per month</h2>
                <p className="mt-0.5 text-xs text-ink-2">By invoice date, paid or not. Credit notes are taken off.</p>
              </div>
              <Table
                variant="modernEmbedded" keyField="id" data={r.tax}
                columns={[
                  { key: 'id', label: 'Month', render: (v) => <span className="text-sm font-medium text-ink">{monthName(v, true)}</span> },
                  { key: 'net', label: 'Before tax', render: (v) => <TextCell>{money(v)}</TextCell> },
                  { key: 'tax', label: 'Tax', render: (v) => <MoneyCell>{money(v)}</MoneyCell> },
                  { key: 'total', label: 'Total', render: (v) => <TextCell>{money(v)}</TextCell> },
                ]}
              />
            </div>
          ) : null}
        </>
      )}
    </Page>
  )
}
