'use client'

import { reportsApi } from '../../lib/api'
import { useApi } from '../../lib/useApi'
import { money } from '../../lib/format'
import { Page, PageHeader, Kpi, Card, ErrorNote, StatusPill } from '../../components/ui'

export default function ReportsPage() {
  const { data, error, loading } = useApi(() => reportsApi.summary(), [])
  const r = data?.data
  const max = Math.max(1, ...(r?.months || []).flatMap((m) => [m.billed, m.collected]))
  return (
    <Page>
      <PageHeader title="Reports" subtitle="Billing and collections across your invoices." />
      <ErrorNote error={error} />
      {loading && !r && <p className="text-sm text-ink-3">Loading…</p>}
      {r && (
        <div className="space-y-5">
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <Kpi label="Billed" value={money(r.totals.billed)} hint={`${r.totals.invoiceCount} invoices`} />
            <Kpi label="Collected" value={money(r.totals.collected)} />
            <Kpi label="Outstanding" value={money(r.totals.outstanding)} />
            <Kpi label="Overdue" value={money(r.totals.overdue)} hint={`${r.totals.overdueCount} invoices`} tone={r.totals.overdue > 0 ? 'text-red-600' : ''} />
          </div>
          <Card>
            <h2 className="mb-4 text-sm font-semibold">Last 12 months</h2>
            {r.months.length === 0 ? <p className="text-sm text-ink-3">Nothing billed yet.</p> : (
              <div className="space-y-3">
                {r.months.map((m) => (
                  <div key={m.month} className="grid grid-cols-[5rem_1fr_9rem] items-center gap-3 text-xs">
                    <span className="text-ink-3">{m.month}</span>
                    <div className="space-y-1" aria-hidden="true">
                      <div className="h-2 rounded bg-sky-400" style={{ width: `${(m.billed / max) * 100}%` }} />
                      <div className="h-2 rounded bg-emerald-500" style={{ width: `${(m.collected / max) * 100}%` }} />
                    </div>
                    <span className="text-right tabular-nums">{money(m.billed)} / {money(m.collected)}</span>
                  </div>
                ))}
                <p className="text-xs text-ink-3"><span className="mr-1 inline-block h-2 w-2 rounded bg-sky-400" />Billed <span className="ml-3 mr-1 inline-block h-2 w-2 rounded bg-emerald-500" />Collected</p>
              </div>
            )}
          </Card>
          <div className="grid gap-5 md:grid-cols-2">
            <Card>
              <h2 className="mb-3 text-sm font-semibold">Top customers</h2>
              {r.topCustomers.length === 0 ? <p className="text-sm text-ink-3">No data yet.</p> : <ul className="divide-y divide-line text-sm dark:divide-neutral-800">{r.topCustomers.map((c) => <li key={c.name} className="flex justify-between py-2"><span>{c.name}</span><span className="font-medium">{money(c.total)}</span></li>)}</ul>}
            </Card>
            <Card>
              <h2 className="mb-3 text-sm font-semibold">By status</h2>
              <ul className="space-y-2 text-sm">{Object.entries(r.byStatus).map(([s, n]) => <li key={s} className="flex items-center justify-between"><StatusPill status={s} /><span className="font-medium">{n}</span></li>)}</ul>
            </Card>
          </div>
        </div>
      )}
    </Page>
  )
}
