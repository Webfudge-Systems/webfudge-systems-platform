'use client'

import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useAuth } from '@webfudge/auth'
import { Badge, Button, Card, FudgeAssistantPage, HomeModeToggle, KPICard, ProgressBar, useHomeMode } from '@webfudge/ui'
import { KpiRow, Loading, NameCell, Notice, Page, PersonCell, Rows, StatusBadge, screen } from '../components/shared'
import CheckInCard from '../components/CheckInCard'
import ImportTeam from '../components/ImportTeam'
import { peopleApi } from '../lib/api'
import { RUN_STATUS } from '../lib/constants'
import { dateRange, monthLabel, plural, shortDate } from '../lib/format'
import { useLoad } from '../lib/useLoad'
import { useViewer } from '../lib/viewer'

function greeting() {
  const h = new Date().getHours()
  if (h < 12) return 'Good morning'
  if (h < 18) return 'Good afternoon'
  return 'Good evening'
}
const link = 'text-sm font-medium text-accent hover:underline'

function Home() {
  const router = useRouter()
  const { user } = useAuth()
  const { can } = useViewer()
  const { mode, setMode, available } = useHomeMode()
  const { data: d, error, reload } = useLoad(() => peopleApi.overview(), [])
  const name = user?.firstName || user?.username
  const title = name ? `${greeting()}, ${name}` : greeting()
  const toggle = <HomeModeToggle mode={mode} onChange={setMode} available={available} />
  const go = (path) => () => router.push(path)

  if (mode === 'ai') return <Page title={title} subtitle="Ask Fudge Nexa about leave, policies and your team." actions={toggle}><FudgeAssistantPage app="people" /></Page>
  if (!d) return <Page title={title} actions={toggle}><Notice error={error} />{error ? null : <Loading />}</Page>

  const hr = can('hr')
  return (
    <Page title={title} subtitle="Your team today." actions={toggle}>
      <Notice error={error} />
      {hr && d.toImport ? <ImportTeam count={d.toImport} onDone={reload} /> : null}
      <KpiRow>
        <KPICard onClick={go('/people')} title="Team" value={d.headcount} subtitle={[d.onboarding && `${d.onboarding} joining`, d.leaving && `${d.leaving} leaving`].filter(Boolean).join(', ') || 'People in the directory'} />
        <KPICard onClick={go('/leave?tab=calendar')} title="Away today" value={d.awayToday.length} subtitle={`${d.awaySoon.length} more in the next 2 weeks`} />
        <KPICard onClick={go('/attendance')} title="Checked in" value={d.presentToday} subtitle="So far today" />
        {can('approvals')
          ? <KPICard onClick={go('/approvals')} title="To approve" value={d.approvals.count} subtitle="Leave, attendance and expenses" />
          : <KPICard onClick={go('/policies')} title="Policies to read" value={d.toAcknowledge.length} subtitle="Waiting for you" />}
      </KpiRow>

      <div className="grid gap-4 lg:grid-cols-3">
        <CheckInCard today={d.attendance} onDone={reload} />
        <Card title="Your leave" subtitle="Days left this year." actions={<Link href="/leave" className={link}>Ask for leave</Link>}>
          <Rows items={d.balances.filter((b) => b.available != null)} empty="Your balance shows here once HR adds you as an employee.">
            {(b) => <><NameCell title={b.name} subtitle={b.pending ? `${b.pending} waiting for approval` : `${b.used} used`} /><span className="text-sm font-semibold tabular-nums text-ink">{b.available}</span></>}
          </Rows>
        </Card>
        <Card title="Away" subtitle="Today and the next 2 weeks.">
          <Rows items={[...d.awayToday.map((a) => ({ ...a, now: true })), ...d.awaySoon].slice(0, 6)} empty="Everyone is in.">
            {(a) => <><PersonCell person={a.employee} /><Badge variant={a.now ? 'warning' : 'default'}>{a.now ? 'Today' : dateRange(a.fromDate, a.toDate)}</Badge></>}
          </Rows>
        </Card>

        {can('approvals') ? (
          <Card title="Waiting for you" subtitle="Oldest first." actions={<Link href="/approvals" className={link}>View all</Link>}>
            <Rows items={d.approvals.items.map((a) => ({ ...a, id: `${a.kind}${a.id}` }))} empty="Nothing to approve.">
              {(a) => <><PersonCell person={a.employee} subtitle={a.title} /><span className="shrink-0 text-xs text-ink-2">{dateRange(a.fromDate, a.toDate)}</span></>}
            </Rows>
          </Card>
        ) : null}
        <Card title="Coming up" subtitle="Holidays, birthdays and work anniversaries.">
          <Rows
            items={[...d.holidays.map((h) => ({ id: `h${h.id}`, date: h.date, title: h.name, sub: h.location || 'Holiday' })), ...d.dates.map((x) => ({ id: `${x.kind}${x.employee.id}`, date: x.date, title: x.employee.name, sub: x.kind === 'birthday' ? 'Birthday' : `${plural(x.years, 'year')} here` }))].sort((a, b) => a.date.localeCompare(b.date)).slice(0, 6)}
            empty="Nothing in the next 2 weeks."
          >
            {(x) => <><NameCell title={x.title} subtitle={x.sub} /><Badge variant="success">{shortDate(x.date)}</Badge></>}
          </Rows>
        </Card>
        {hr ? (
          <Card title="HR desk" subtitle="What needs a look.">
            <ul className="divide-y divide-line">
              <li className="flex items-center justify-between gap-4 py-3"><Link href="/helpdesk" className="text-sm text-ink hover:underline">Open helpdesk requests</Link><span className="text-sm font-semibold tabular-nums text-ink">{d.openTickets}</span></li>
              <li className="flex items-center justify-between gap-4 py-3"><Link href="/checklists" className="text-sm text-ink hover:underline">Joining or leaving</Link><span className="text-sm font-semibold tabular-nums text-ink">{d.onboarding + d.leaving}</span></li>
              <li className="flex items-center justify-between gap-4 py-3"><Link href="/payroll" className="text-sm text-ink hover:underline">{d.lastRun ? `Payroll, ${monthLabel(d.lastRun.month)}` : 'Payroll'}</Link>{d.lastRun ? <StatusBadge status={d.lastRun.status} map={RUN_STATUS} /> : <span className="text-xs text-ink-2">No run yet</span>}</li>
            </ul>
          </Card>
        ) : null}
        <Card title="By department" subtitle="Where the team sits.">
          <Rows items={d.departments.map((x) => ({ ...x, id: x.name }))} empty="Departments show here once people are added.">
            {(x) => <><span className="min-w-0 flex-1 truncate text-sm text-ink">{x.name}</span><ProgressBar value={(x.count / d.headcount) * 100} label={false} size="sm" /><span className="w-6 text-right text-sm tabular-nums text-ink">{x.count}</span></>}
          </Rows>
        </Card>
        {d.toAcknowledge.length ? (
          <Card title="Policies to read" actions={<Link href="/policies" className={link}>Open</Link>}>
            <Rows items={d.toAcknowledge}>{(p) => <span className="text-sm text-ink">{p.title}</span>}</Rows>
          </Card>
        ) : null}
      </div>
    </Page>
  )
}

export default screen('self', 'Home', Home)
