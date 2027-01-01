'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import { useRouter } from 'next/navigation'
import { Button, Card, DashboardProgressRow, FlowFunnel, HeatGrid, ReportKpis, ReportLine, ReportLines, ReportSkeleton, ReportToolbar, TrendCard, formatRelativeTime, plural, useReportRange } from '@webfudge/ui'
import { CardLink, Notice, Page, listOf, signedOut } from '../../components/shared'
import { useHub } from '../../components/saas/HubShell'
import { activitySubject, activityVerb, personName } from '../../lib/activity'
import { auditService, usersService } from '../../lib/api'
import { api } from '../../lib/saas'
import { buildTeamReport } from '../../lib/teamReport'

const initial = (name) => String(name || '?').charAt(0).toUpperCase()

/** People per department or role; the biggest group is the orange one. */
function Groups({ list, empty }) {
  if (!list.length) return <p className="text-sm text-ink-2">{empty}</p>
  return (
    <div className="space-y-5">
      {list.map((g, n) => <DashboardProgressRow key={g.name} label={g.name} pill={plural(g.count, 'person', 'people')} avatarFallback={initial(g.name)} percent={(g.count / list[0].count) * 100} highlight={n === 0} />)}
    </div>
  )
}

export default function DashboardPage() {
  const router = useRouter()
  const org = useHub()?.currentOrg
  const [data, setData] = useState(null)
  const [invites, setInvites] = useState(0)
  const [error, setError] = useState(null)
  const daily = data?.daily
  const range = useReportRange({ first: data ? daily?.firstDay || 'none' : '' })

  const load = useCallback(async () => {
    setError(null)
    try {
      // Members are the page; without the activity the page still works, it only says so.
      const [users, days, recent] = await Promise.all([
        usersService.list(),
        auditService.daily().catch(() => null),
        auditService.list({ page: 1, pageSize: 6 }).catch(() => ({ rows: [] })),
      ])
      setData({ users: listOf(users), daily: days, recent: recent.rows.map((r) => (r.attributes ? { id: r.id, ...r.attributes } : r)) })
    } catch (e) {
      if (!signedOut(e)) setError(e)
    }
  }, [])
  useEffect(() => { load() }, [load])

  useEffect(() => {
    if (!org?.isAdmin) return undefined
    let alive = true
    api(`/api/saas/organizations/${org.id}/invitations`).then((d) => alive && setInvites(d.invitations.length)).catch(() => {})
    return () => { alive = false }
  }, [org?.id, org?.isAdmin])

  const r = useMemo(() => (data ? buildTeamReport({ ...data, invites, range }) : null), [data, invites, range])

  return (
    <Page title="Dashboard" subtitle="Your team, and how it uses Fudge OS" breadcrumb={[{ label: 'Dashboard', href: '/' }]}>
      <ReportToolbar range={range}>
        <Button rounded="pill" onClick={() => router.push('/users?invite=1')}>Add a user</Button>
      </ReportToolbar>
      {error ? <Notice error={error} /> : null}
      {!r ? (error ? null : <ReportSkeleton />) : (
        <>
          <ReportKpis items={r.kpis} onOpen={(href) => router.push(href)} />
          {daily ? (
            <div className="grid grid-cols-1 gap-6 xl:grid-cols-3">
              <TrendCard title="Team activity" measures={r.measures} className="xl:col-span-2" />
              <Card title="From invited to active" subtitle="How many people really use the apps" className="flex flex-col">
                <FlowFunnel stages={r.flow} className="flex-1" />
              </Card>
            </div>
          ) : <Notice>Team activity could not be loaded, so this page shows your members only.</Notice>}
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
            <Card title="Most active people" subtitle="Things done in this period">
              {r.top.length ? (
                <div className="space-y-5">
                  {r.top.map((p, n) => <DashboardProgressRow key={p.id} label={p.name} meta={p.role} pill={p.count.toLocaleString('en-IN')} avatarFallback={initial(p.name)} percent={(p.count / r.top[0].count) * 100} highlight={n === 0} />)}
                </div>
              ) : <p className="text-sm text-ink-2">Nothing was done in this period.</p>}
            </Card>
            <Card title="People by department" subtitle={r.noDepartment ? `${plural(r.noDepartment, 'person', 'people')} without a department` : 'Everyone has a department'} actions={<CardLink href="/departments">Open</CardLink>}>
              <Groups list={r.departments} empty="Add people to a department to see them here." />
            </Card>
            <Card title="People by role" subtitle="What they are allowed to do" actions={<CardLink href="/roles">Open</CardLink>}>
              <ReportLines>{r.roles.map((g) => <ReportLine key={g.name} label={g.name} value={g.count} />)}</ReportLines>
            </Card>
          </div>
          {daily?.rows.length ? (
            <Card title="When your team works" subtitle="Things done each day, last ten months">
              <HeatGrid daily={r.days} weeks={44} format={(n) => plural(n, 'thing')} label="Things done each day" />
            </Card>
          ) : null}
          <Card title="Latest activity" actions={<CardLink href="/audit-logs">See all</CardLink>}>
            {data.recent.length ? (
              <ul className="divide-y divide-line">
                {data.recent.map((row) => (
                  <li key={row.id} className="flex items-center justify-between gap-4 py-3 first:pt-0 last:pb-0">
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium text-ink">{row.summary || `${activityVerb(row.action)} ${activitySubject(row.subjectType).toLowerCase()}`}</p>
                      <p className="truncate text-xs text-ink-2">{[personName(row.actor), activitySubject(row.subjectType)].filter(Boolean).join(' · ')}</p>
                    </div>
                    <time dateTime={row.createdAt} className="shrink-0 text-xs tabular-nums text-ink-3">{row.createdAt ? formatRelativeTime(row.createdAt) : ''}</time>
                  </li>
                ))}
              </ul>
            ) : <p className="text-sm text-ink-2">What your team does in the apps shows up here.</p>}
          </Card>
        </>
      )}
    </Page>
  )
}
