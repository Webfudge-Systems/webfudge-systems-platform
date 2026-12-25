'use client'

import Link from 'next/link'
import { Plus } from 'lucide-react'
import { invoicesApi } from '../lib/api'
import { useApi } from '../lib/useApi'
import { money, fmtDate } from '../lib/format'
import { INVOICE_SITE } from '../lib/site'
import { FudgeAssistantPage, HomeModeToggle, useHomeMode } from '@webfudge/ui'
import { Page, PageHeader, Kpi, Card, Button, StatusPill, ErrorNote, Empty } from '../components/ui'

export default function HomePage() {
  const { mode, setMode, available: aiAvailable } = useHomeMode()
  const { data, error, loading } = useApi(() => invoicesApi.list({ sort: 'createdAt:desc', 'pagination[pageSize]': 500 }), [])
  const all = data?.data || []
  const today = new Date().toISOString().slice(0, 10)
  const live = all.filter((i) => !['DRAFT', 'CANCELLED'].includes(i.status))
  const sum = (arr, f) => arr.reduce((s, x) => s + Number(f(x) || 0), 0)
  const overdue = live.filter((i) => Number(i.balanceDue) > 0 && i.dueDate && i.dueDate < today)
  const actions = (
    <>
      <HomeModeToggle mode={mode} onChange={setMode} available={aiAvailable} />
      <Link href="/invoices/new"><Button><Plus className="h-4 w-4" />New invoice</Button></Link>
    </>
  )
  if (mode === 'ai') {
    return (
      <Page>
        <PageHeader title={INVOICE_SITE.name} subtitle="Ask Fudge AI about your billing." actions={actions} />
        <FudgeAssistantPage app="invoice" />
      </Page>
    )
  }
  return (
    <Page>
      <PageHeader title={INVOICE_SITE.name} subtitle="Where your billing stands today." actions={actions} />
      <ErrorNote error={error} />
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Kpi label="Outstanding" value={money(sum(live, (i) => i.balanceDue))} hint={`${live.filter((i) => Number(i.balanceDue) > 0).length} open invoices`} />
        <Kpi label="Overdue" value={money(sum(overdue, (i) => i.balanceDue))} hint={`${overdue.length} invoices`} tone={overdue.length ? 'text-red-600' : ''} />
        <Kpi label="Collected" value={money(sum(live, (i) => i.amountPaid))} />
        <Kpi label="Drafts" value={String(all.filter((i) => i.status === 'DRAFT').length)} />
      </div>
      <Card className="mt-6">
        <div className="mb-3 flex items-center justify-between"><h2 className="text-sm font-semibold">Recent invoices</h2><Link href="/invoices" className="text-sm text-accent hover:underline">View all</Link></div>
        {loading && !data ? <p className="text-sm text-ink-3">Loading…</p> : all.length === 0 ? (
          <Empty title="No invoices yet" hint="Create your first invoice. Add customers and items first if you want to reuse them." action={<Link href="/invoices/new"><Button>New invoice</Button></Link>} />
        ) : (
          <ul className="divide-y divide-line text-sm dark:divide-neutral-800">
            {all.slice(0, 8).map((i) => (
              <li key={i.id}><Link href={`/invoices/${i.id}`} className="flex items-center justify-between gap-3 py-2.5 hover:text-accent">
                <span className="min-w-0 truncate"><span className="font-medium">{i.invoiceNumber}</span> <span className="text-ink-3">· {i.billToCompany || i.billToName} · {fmtDate(i.invoiceDate)}</span></span>
                <span className="flex items-center gap-3"><StatusPill status={i.status} /><span className="w-28 text-right font-medium tabular-nums">{money(i.total, i.currency)}</span></span>
              </Link></li>
            ))}
          </ul>
        )}
      </Card>
    </Page>
  )
}
