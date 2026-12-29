'use client'

import { useState } from 'react'
import { Button, KPICard, TabsWithActions } from '@webfudge/ui'
import { CalendarCheck } from 'lucide-react'
import CheckInCard from '../../components/CheckInCard'
import { DataTable, EmptyState, FormModal, KpiRow, MonthPicker, Notice, Page, PersonCell, StatusBadge, screen } from '../../components/shared'
import { peopleApi } from '../../lib/api'
import { DAY_STATE, REQUEST_STATUS } from '../../lib/constants'
import { hours, longDate, thisMonth, time, today, weekday } from '../../lib/format'
import { useLoad } from '../../lib/useLoad'
import { useViewer } from '../../lib/viewer'

/** One letter and a tint per day, so a month fits on one row. */
const CELL = { present: ['P', 'bg-sage text-sage-ink'], half_day: ['½', 'bg-sand-soft text-sand-ink'], absent: ['A', 'bg-rose-soft text-rose-ink'], missing: ['?', 'bg-rose-soft text-rose-ink'], leave: ['L', 'bg-sky-soft text-sky-ink'], holiday: ['H', 'bg-canvas-2 text-ink-2'], off: ['', 'bg-canvas'], pending: ['', 'bg-canvas'] }

function DayCell({ day, onClick }) {
  if (!day) return <span className="block h-7 w-7" />
  const [letter, tint] = CELL[day.state]
  const text = [longDate(day.date), DAY_STATE[day.state][0], day.checkIn && `${time(day.checkIn)} to ${time(day.checkOut)}`, day.late && 'late', day.note].filter(Boolean).join(', ')
  const cls = `!flex !h-7 !min-h-0 !w-7 !items-center !justify-center !p-0 text-[11px] font-medium ${tint} ${day.late ? 'ring-1 ring-sand-ink/50' : ''}`
  return onClick
    ? <Button variant="ghost" size="sm" rounded="pill" className={cls} title={text} aria-label={text} onClick={onClick}>{letter}</Button>
    : <span className={`rounded-pill ${cls}`} title={text} aria-label={text}>{letter}</span>
}

function Mine({ month, reload }) {
  const { data, error, loading } = useLoad(() => peopleApi.attendance.register({ month, scope: 'mine' }), [month, reload])
  const me = data?.employees[0]
  const rows = (me?.days || []).filter(Boolean).filter((d) => d.state !== 'off').map((d) => ({ ...d, id: d.date })).reverse()
  return (
    <div className="space-y-6">
      <Notice error={error} />
      <KpiRow>
        <KPICard title="Days worked" value={me?.present ?? '–'} />
        <KPICard title="Hours" value={hours(me?.minutes)} />
        <KPICard title="Late" value={me?.late ?? '–'} />
        <KPICard title="No record" value={me?.missing ?? '–'} subtitle="Send a request to correct a day" />
      </KpiRow>
      <DataTable rows={data ? rows : null} loading={loading} pageSize={31} columns={[
        { key: 'date', title: 'Day', render: (d) => `${weekday(d)}, ${longDate(d)}` },
        { key: 'state', title: 'Status', render: (s) => <StatusBadge status={s} map={DAY_STATE} /> },
        { key: 'checkIn', title: 'In', render: (at, d) => <>{time(at)}{d.late ? <span className="ml-2 text-xs text-sand-ink">Late</span> : null}</> },
        { key: 'checkOut', title: 'Out', render: time },
        { key: 'minutes', title: 'Worked', render: hours },
      ]} empty={<EmptyState icon={CalendarCheck} title="Nothing this month" description="Check in to start your record." />} />
    </div>
  )
}

function Team({ month, hr, reload, onMark }) {
  const { data, error, loading } = useLoad(() => peopleApi.attendance.register({ month, scope: 'team' }), [month, reload])
  const count = data?.employees[0]?.days.length || 0
  const columns = [
    { key: 'name', title: 'Person', render: (_, e) => <PersonCell person={e} href={`/people/${e.id}`} /> },
    ...Array.from({ length: count }, (_, i) => ({ key: `d${i}`, title: String(i + 1), className: '!px-0.5', headerClassName: '!px-0.5 text-center', render: (_, e) => <DayCell day={e.days[i]} onClick={hr && e.days[i] ? () => onMark(e, e.days[i]) : undefined} /> })),
    { key: 'present', title: 'Worked' }, { key: 'leave', title: 'Leave' }, { key: 'missing', title: 'Missing' }, { key: 'late', title: 'Late' },
  ]
  return (
    <div className="space-y-4">
      <Notice error={error} />
      <DataTable rows={data?.employees} loading={loading} columns={columns} empty={<EmptyState icon={CalendarCheck} title="No one to show" description="People who report to you appear here." />} />
      <p className="text-xs text-ink-2">P present, ½ half day, L leave, H holiday, A absent, ? no record. A ring means a late start.{hr ? ' Choose a day to correct it.' : ''}</p>
    </div>
  )
}

function Requests({ team, reload }) {
  const { data, error, loading } = useLoad(() => peopleApi.attendance.requests({ scope: team ? undefined : 'mine' }), [team, reload])
  return (
    <><Notice error={error} /><DataTable rows={data} loading={loading} columns={[
      team && { key: 'employee', title: 'Person', render: (e) => <PersonCell person={e} /> },
      { key: 'date', title: 'Day', render: longDate }, { key: 'checkIn', title: 'In', render: time }, { key: 'checkOut', title: 'Out', render: time },
      { key: 'reason', title: 'Reason', render: (v, r) => <div className="max-w-xs"><p>{v}</p>{r.decisionNote ? <p className="text-xs text-ink-2">Reply: {r.decisionNote}</p> : null}</div> },
      { key: 'status', title: 'Status', render: (s) => <StatusBadge status={s} map={REQUEST_STATUS} /> },
    ].filter(Boolean)} empty={<EmptyState title="No requests" description="Ask for a correction when you forgot to check in or worked elsewhere." />} /></>
  )
}

const TIMES = [{ name: 'inTime', label: 'In', type: 'time', default: '09:30' }, { name: 'outTime', label: 'Out', type: 'time', default: '18:30' }]

function Attendance() {
  const { me, can } = useViewer()
  const hr = can('hr')
  const team = can('team')
  const [tab, setTab] = useState(me.employeeId ? 'mine' : 'team')
  const [month, setMonth] = useState(thisMonth())
  const [version, setVersion] = useState(0)
  const [asking, setAsking] = useState(false)
  const [marking, setMarking] = useState(null)
  const refresh = () => { setVersion((v) => v + 1); setAsking(false); setMarking(null) }
  const overview = useLoad(() => peopleApi.overview().then((d) => d.attendance), [version])
  const hhmm = (at) => (at ? new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit', timeZone: me.timeZone }).format(new Date(at)) : null)
  const tabs = [me.employeeId && ['mine', 'Mine'], team && ['team', 'Team'], ['requests', 'Requests']].filter(Boolean)

  return (
    <Page title="Attendance" subtitle="Check in, see the month, and correct a day." breadcrumb={[{ label: 'Time' }, { label: 'Attendance' }]}
      actions={me.employeeId ? <Button rounded="pill" onClick={() => setAsking(true)}>Request a correction</Button> : null}>
      {me.employeeId && overview.data ? <CheckInCard today={overview.data} onDone={refresh} /> : null}
      <TabsWithActions variant="pill" activeTab={tab} onTabChange={setTab} tabs={tabs.map(([key, label]) => ({ key, label }))} />
      {tab === 'requests' ? null : <div className="flex justify-end"><MonthPicker month={month} onChange={setMonth} /></div>}
      {tab === 'mine' ? <Mine month={month} reload={version} /> : null}
      {tab === 'team' ? <Team month={month} hr={hr} reload={version} onMark={(employee, day) => setMarking({ employee, day })} /> : null}
      {tab === 'requests' ? <Requests team={team} reload={version} /> : null}
      <FormModal open={asking && {}} title="Request a correction" subtitle="Your manager approves it, then the day is updated." submitLabel="Send request"
        fields={[{ name: 'date', label: 'Day', type: 'date', required: true, max: today(), default: today(), wide: true }, ...TIMES.map((t) => ({ ...t, required: true })), { name: 'reason', label: 'Reason', required: true, wide: true, placeholder: 'Client visit in Pune' }]}
        onClose={() => setAsking(false)} onSubmit={peopleApi.attendance.request} onDone={refresh} />
      <FormModal open={marking && { inTime: hhmm(marking.day.checkIn), outTime: hhmm(marking.day.checkOut), note: marking.day.note }} title={marking ? `${marking.employee.name}, ${longDate(marking.day.date)}` : ''}
        fields={[{ name: 'status', label: 'Status', type: 'select', placeholder: 'Work out from the times', options: [['present', 'Present'], ['half_day', 'Half day'], ['absent', 'Absent']], wide: true }, ...TIMES.map((t) => ({ ...t, show: (v) => v.status !== 'absent' })), { name: 'note', label: 'Note', wide: true }]}
        onClose={() => setMarking(null)} onSubmit={(b) => peopleApi.attendance.mark({ ...b, date: marking.day.date, employee: marking.employee.id })} onDone={refresh} />
    </Page>
  )
}

export default screen('self', 'Attendance', Attendance)
