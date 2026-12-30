'use client'

import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useAuth } from '@webfudge/auth'
import { Button, Card, EmptyState, FudgeAssistantPage, HomeModeToggle, KPICard, useHomeMode } from '@webfudge/ui'
import { Plus } from 'lucide-react'
import { invoicesApi } from '../lib/api'
import { useApi } from '../lib/useApi'
import { money, fmtDate } from '../lib/format'
import { KpiRow, Loading, NameCell, Notice, Page, StatusBadge } from '../components/shared'

function greeting() {
  const h = new Date().getHours()
  if (h < 12) return 'Good morning'
  if (h < 18) return 'Good afternoon'
  return 'Good evening'
}

export default function HomePage() {
  const router = useRouter()
  const { user } = useAuth()
  const { mode, setMode, available: aiAvailable } = useHomeMode()
  const { data, error, loading } = useApi(() => invoicesApi.list({ sort: 'createdAt:desc', 'pagination[pageSize]': 500 }), [])
  const all = data?.data || []
  const today = new Date().toISOString().slice(0, 10)
  const live = all.filter((i) => !['DRAFT', 'CANCELLED'].includes(i.status))
  const sum = (arr, f) => arr.reduce((s, x) => s + Number(f(x) || 0), 0)
  const open = live.filter((i) => Number(i.balanceDue) > 0)
  const overdue = open.filter((i) => i.dueDate && i.dueDate < today)
  const drafts = all.filter((i) => i.status === 'DRAFT')
  const name = user?.firstName || user?.username
  const title = name ? `${greeting()}, ${name}` : greeting()

  const toggle = <HomeModeToggle mode={mode} onChange={setMode} available={aiAvailable} />
  if (mode === 'ai') {
    return (
      <Page title={title} subtitle="Ask Fudge Nexa about your billing." actions={toggle}>
        <FudgeAssistantPage app="invoice" />
      </Page>
    )
  }

  const go = (path) => () => router.push(path)
  return (
    <Page
      title={title}
      subtitle="Where your billing stands today."
      actions={<>{toggle}<Link href="/invoices/new"><Button rounded="pill"><Plus className="h-4 w-4" />New invoice</Button></Link></>}
    >
      <Notice error={error} />
      <KpiRow>
        <KPICard onClick={go('/invoices')} title="Outstanding" value={money(sum(open, (i) => i.balanceDue))} subtitle={`${open.length} open invoices`} />
        <KPICard onClick={go('/invoices')} title="Overdue" value={money(sum(overdue, (i) => i.balanceDue))} subtitle={`${overdue.length} invoices`} />
        <KPICard onClick={go('/payments')} title="Collected" value={money(sum(live, (i) => i.amountPaid))} subtitle="Across sent invoices" />
        <KPICard onClick={go('/invoices')} title="Drafts" value={String(drafts.length)} subtitle="Not sent yet" />
      </KpiRow>
      {loading && !data ? (
        <Loading />
      ) : (
        <Card title="Recent invoices" subtitle="Your latest billing." actions={<Link href="/invoices" className="text-sm font-medium text-accent hover:underline">View all</Link>}>
          {all.length === 0 ? (
            <EmptyState title="No invoices yet" description="Create your first invoice. Add customers and items first if you want to reuse them." action={<Link href="/invoices/new"><Button rounded="pill">New invoice</Button></Link>} />
          ) : (
            <ul className="divide-y divide-line">
              {all.slice(0, 8).map((i) => (
                <li key={i.id}>
                  <Link href={`/invoices/${i.id}`} className="flex items-center justify-between gap-4 rounded-ctl px-2 py-3 hover:bg-canvas">
                    <NameCell title={i.invoiceNumber} subtitle={`${i.billToCompany || i.billToName || '—'} · ${fmtDate(i.invoiceDate)}`} />
                    <span className="flex shrink-0 items-center gap-4">
                      <StatusBadge status={i.status} />
                      <span className="w-28 text-right text-sm font-medium tabular-nums text-ink">{money(i.total, i.currency)}</span>
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </Card>
      )}
    </Page>
  )
}
