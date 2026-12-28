'use client'

import { Card, EmptyState, HatchedBarChart, KPICard } from '@webfudge/ui'
import { reportsApi } from '../../lib/api'
import { useApi } from '../../lib/useApi'
import { money, INVOICE_STATUS } from '../../lib/format'
import { KpiRow, Loading, Notice, Page, StatusBadge } from '../../components/shared'

const compact = (v) => new Intl.NumberFormat('en-IN', { notation: 'compact', maximumFractionDigits: 1 }).format(v)

export default function ReportsPage() {
  const { data, error, loading } = useApi(() => reportsApi.summary(), [])
  const r = data?.data
  const series = (key) => (r?.months || []).map((m) => ({ name: m.month, value: Number(m[key] || 0), tip: money(m[key]) }))
  return (
    <Page title="Reports" subtitle="Billing and collections across your invoices.">
      <Notice error={error} />
      {loading && !r && <Loading />}
      {r && (
        <>
          <KpiRow>
            <KPICard title="Billed" value={money(r.totals.billed)} subtitle={`${r.totals.invoiceCount} invoices`} />
            <KPICard title="Collected" value={money(r.totals.collected)} subtitle="Payments received" />
            <KPICard title="Outstanding" value={money(r.totals.outstanding)} subtitle="Still to collect" />
            <KPICard title="Overdue" value={money(r.totals.overdue)} subtitle={`${r.totals.overdueCount} invoices`} />
          </KpiRow>
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            <Card title="Billed" subtitle="Last 12 months">
              {r.months.length === 0 ? <EmptyState title="Nothing billed yet" /> : <HatchedBarChart data={series('billed')} formatValue={compact} />}
            </Card>
            <Card title="Collected" subtitle="Last 12 months">
              {r.months.length === 0 ? <EmptyState title="Nothing collected yet" /> : <HatchedBarChart data={series('collected')} formatValue={compact} />}
            </Card>
          </div>
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            <Card title="Top customers" subtitle="By amount billed">
              {r.topCustomers.length === 0 ? (
                <EmptyState title="No data yet" />
              ) : (
                <ul className="divide-y divide-line">
                  {r.topCustomers.map((c) => (
                    <li key={c.name} className="flex items-center justify-between gap-4 py-3 text-sm">
                      <span className="truncate font-semibold text-ink">{c.name}</span>
                      <span className="font-medium tabular-nums text-ink">{money(c.total)}</span>
                    </li>
                  ))}
                </ul>
              )}
            </Card>
            <Card title="By status" subtitle="Invoices in each stage">
              <ul className="divide-y divide-line">
                {Object.entries(r.byStatus).map(([s, n]) => (
                  <li key={s} className="flex items-center justify-between py-3 text-sm">
                    <StatusBadge status={s} map={INVOICE_STATUS} />
                    <span className="font-medium tabular-nums text-ink">{n}</span>
                  </li>
                ))}
              </ul>
            </Card>
          </div>
        </>
      )}
    </Page>
  )
}
