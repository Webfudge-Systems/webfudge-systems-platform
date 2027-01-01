'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import { BarChart3 } from 'lucide-react'
import { Button, Card, DashboardProgressRow, EmptyState, FlowFunnel, HeatGrid, ReportKpis, ReportLine, ReportLines, ReportSkeleton, ReportTable, ReportToolbar, Select, TrendCard, plural, useReportRange } from '@webfudge/ui'
import PMPageHeader from '../../components/PMPageHeader'
import { LoadError } from '../../components/shared'
import strapiClient from '../../lib/strapiClient'
import { buildWorkReport } from '../../lib/workReport'

const toOptions = (list) => list.map((x) => ({ value: String(x.id), label: x.name }))

export default function ReportsPage() {
  const router = useRouter()
  const [client, setClient] = useState('')
  const [project, setProject] = useState('')
  const [answer, setAnswer] = useState(null) // { data, meta }
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const latest = useRef(0)
  const data = answer?.data
  const { manager = false, clients = [], projects = [] } = answer?.meta || {}

  const range = useReportRange({ first: data ? data.firstDay || 'none' : '' })
  const { max } = range
  const [from, to] = max ? ['', ''] : [range.from, range.to]

  const load = useCallback(async () => {
    const mine = ++latest.current
    setLoading(true)
    setError('')
    try {
      const res = await strapiClient.get('/work-reports', { ...(max ? { range: 'max' } : { from, to }), ...(client ? { clientAccountId: client } : {}), ...(project ? { projectId: project } : {}) })
      if (mine === latest.current) setAnswer(res)
    } catch (e) {
      if (mine === latest.current) setError(e?.message || 'Could not load the report. Please try again.')
    } finally {
      if (mine === latest.current) setLoading(false)
    }
  }, [from, to, max, client, project])
  useEffect(() => { load() }, [load])

  const scope = [...projects, ...clients.map((c) => ({ ...c, id: `c${c.id}` }))].find((x) => String(x.id) === (project || `c${client}`))?.name
  const r = useMemo(() => (data && !loading && range.from ? buildWorkReport(data, range, { manager, scope }) : null), [data, loading, range, manager, scope])
  const nothing = r && !data.firstDay && !client && !project
  const topHours = r?.sections.clients.rows.slice(0, 5) || []

  return (
    <div className="space-y-6 p-4 md:p-6">
      <PMPageHeader title="Reports" subtitle="What got done, how long it took and what is running late" breadcrumb={[{ label: 'Reports', href: '/reports' }]} showBack={false} hideBreadcrumb />
      <ReportToolbar range={range} ready={Boolean(r)} report={() => r.file}>
        {clients.length ? <Select aria-label="Client" containerClassName="w-40" placeholder="All clients" value={client} options={toOptions(clients)} onChange={(v) => { setClient(v || ''); setProject('') }} /> : null}
        <Select aria-label="Project" containerClassName="w-44" placeholder="All projects" value={project} options={toOptions(projects.filter((p) => !client || String(p.clientId) === client))} onChange={(v) => setProject(v || '')} />
      </ReportToolbar>
      <LoadError message={error} onRetry={load} />
      {!r ? (error ? null : <ReportSkeleton />) : nothing ? (
        <Card><EmptyState icon={BarChart3} title="Nothing to report yet" description="Your numbers show up here once there are tasks or logged hours." action={<Button rounded="pill" onClick={() => router.push('/projects')}>Open projects</Button>} /></Card>
      ) : (
        <>
          <ReportKpis items={r.kpis} onOpen={(href) => router.push(href)} />
          <div className="grid grid-cols-1 gap-6 xl:grid-cols-3">
            <TrendCard title="Work over time" measures={r.measures} className="xl:col-span-2" />
            <Card title="Keeping to due dates" subtitle="Tasks due in this period" className="flex flex-col">
              {r.flow[0].value ? <FlowFunnel stages={r.flow} className="flex-1" /> : <p className="text-sm text-ink-2">No tasks were due in this period.</p>}
            </Card>
          </div>
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
            <Card title="How work is going" subtitle="Tasks finished in this period, and open ones today">
              <ReportLines>{r.health.map((h) => <ReportLine key={h.label} {...h} />)}</ReportLines>
            </Card>
            <Card title="Open tasks" subtitle="By status, as of today">
              {r.sections.statuses.rows.length ? <ReportLines>{r.sections.statuses.rows.map((x) => <ReportLine key={x.id} label={x.label} value={x.count} />)}</ReportLines> : <p className="text-sm text-ink-2">Everything is done.</p>}
            </Card>
            <Card title={manager ? 'Where the hours go' : 'Where your hours go'} subtitle="Logged time by client">
              {topHours.length ? (
                <div className="space-y-5">
                  {topHours.map((c, n) => <DashboardProgressRow key={c.id} label={c.name} meta={`${c.billablePct ?? 0}% billable`} pill={`${c.hours}h`} avatarFallback={c.name.charAt(0).toUpperCase()} percent={(c.hours / topHours[0].hours) * 100} highlight={n === 0} />)}
                </div>
              ) : <p className="text-sm text-ink-2">No hours logged in this period.</p>}
            </Card>
          </div>
          <Card title="When work gets finished" subtitle="Tasks finished each day, last ten months">
            <HeatGrid daily={r.daily.finished} weeks={44} format={(n) => plural(n, 'task')} label="Tasks finished each day" />
          </Card>
          <ReportTable section={r.sections.projects} report={r.file} onRowClick={(p) => router.push(`/projects/${p.slug || p.id}`)} />
          {r.sections.people ? <ReportTable section={r.sections.people} report={r.file} /> : null}
          <ReportTable section={r.sections.clients} report={r.file} />
          <ReportTable section={r.sections.tasks} report={r.file} />
        </>
      )}
    </div>
  )
}
