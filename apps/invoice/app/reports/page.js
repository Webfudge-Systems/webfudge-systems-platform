'use client'

import { useMemo } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { BarChart3 } from 'lucide-react'
import { Button, Card, DashboardProgressRow, EmptyState, FlowFunnel, ReportKpis, ReportLine, ReportLines, ReportSkeleton, ReportTable, ReportToolbar, TrendCard, useReportRange } from '@webfudge/ui'
import { Notice, Page } from '../../components/shared'
import { invoicesApi, paymentsApi } from '../../lib/api'
import { many } from '../../lib/format'
import { buildReport, firstDay } from '../../lib/report'
import { useApi } from '../../lib/useApi'

export default function ReportsPage() {
  const router = useRouter()
  const { data, error } = useApi(async () => {
    const [invoices, payments] = await Promise.all([invoicesApi.all(), paymentsApi.all()])
    return { invoices, payments }
  }, [])
  const range = useReportRange({ preset: '12m', first: useMemo(() => (data ? firstDay(data) : ''), [data]) })
  const r = useMemo(() => (data && range.from ? buildReport(data, range) : null), [data, range])
  const empty = data && !data.invoices.length

  return (
    <Page title="Reports" subtitle="What you billed, what came in and who still has to pay" breadcrumb={[{ label: 'Reports', href: '/reports' }]}>
      {empty ? null : <ReportToolbar range={range} ready={Boolean(r)} report={() => r.file} />}
      <Notice error={error} />
      {empty ? (
        <Card><EmptyState icon={BarChart3} title="Nothing to report yet" description="Your numbers show up here after the first invoice." action={<Link href="/invoices/new"><Button rounded="pill">New invoice</Button></Link>} /></Card>
      ) : !r ? (error ? null : <ReportSkeleton />) : (
        <>
          {r.others ? <Notice>{`These numbers are in ${r.currency}. ${many(r.others, 'invoice')} in other currencies ${r.others === 1 ? 'is' : 'are'} not counted.`}</Notice> : null}
          <ReportKpis items={r.kpis} onOpen={(href) => router.push(href)} />
          <div className="grid grid-cols-1 gap-6 xl:grid-cols-3">
            <TrendCard title="Money over time" measures={r.measures} className="xl:col-span-2" />
            <Card title="From invoice to payment" subtitle="Invoices dated in this period" className="flex flex-col">
              {r.flow[0].value ? <FlowFunnel stages={r.flow} className="flex-1" /> : <p className="text-sm text-ink-2">No invoices in this period.</p>}
              <div className="mt-5 border-t border-line pt-4"><ReportLines>{r.facts.map((f) => <ReportLine key={f.label} {...f} />)}</ReportLines></div>
            </Card>
          </div>
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
            <Card title="Who owes the most" subtitle="As of today">
              {r.owes.length ? (
                <div className="space-y-5">
                  {r.owes.slice(0, 5).map((o, n) => <DashboardProgressRow key={o.name} label={o.name} meta={o.late ? `${r.money(o.late)} is late` : 'Nothing late'} pill={r.money(o.open)} avatarFallback={o.name.charAt(0).toUpperCase()} percent={(o.open / r.owes[0].open) * 100} highlight={n === 0} />)}
                </div>
              ) : <p className="text-sm text-ink-2">Everyone has paid.</p>}
            </Card>
            <Card title="How late the money is" subtitle="As of today">
              <ReportLines>{r.ages.map((a, n) => <ReportLine key={a.id} label={a.label} hint={a.count ? many(a.count, 'invoice') : 'None'} value={r.money(a.total)} tone={a.total && n > 1 ? 'text-rose-ink' : ''} />)}</ReportLines>
            </Card>
            <Card title="How customers paid" subtitle="Payments in this period">
              {r.methods.length ? <ReportLines>{r.methods.map((m) => <ReportLine key={m.id} label={m.label} hint={many(m.count, 'payment')} value={r.money(m.total)} />)}</ReportLines> : <p className="text-sm text-ink-2">No payments in this period.</p>}
            </Card>
          </div>
          <ReportTable section={r.sections.customers} report={r.file} />
          <ReportTable section={r.sections.tax} report={r.file} pageSize={12} />
        </>
      )}
    </Page>
  )
}
