'use client'

import { useState } from 'react'
import { Button, Card, KPICard, TabsWithActions } from '@webfudge/ui'
import { ratioPercent } from '@webfudge/utils'
import { CalendarDays } from 'lucide-react'
import { DataTable, EmptyState, FormModal, KpiRow, Loading, MonthPicker, Notice, Page, PersonCell, StatusBadge, screen } from '../../components/shared'
import { peopleApi } from '../../lib/api'
import { REQUEST_STATUS } from '../../lib/constants'
import { dateRange, plural, thisMonth, today } from '../../lib/format'
import { useAction, useLoad } from '../../lib/useLoad'
import { useViewer } from '../../lib/viewer'

function Calendar() {
  const [month, setMonth] = useState(thisMonth())
  const { data, error } = useLoad(() => peopleApi.leave.calendar(month), [month])
  if (!data) return error ? <Notice error={error} /> : <Loading />
  const [y, m] = month.split('-').map(Number)
  const days = Array.from({ length: new Date(Date.UTC(y, m, 0)).getUTCDate() }, (_, i) => `${month}-${String(i + 1).padStart(2, '0')}`)
  const lead = (new Date(`${days[0]}T00:00:00Z`).getUTCDay() + 6) % 7
  return (
    <Card title="Who is away" subtitle="Everyone sees names and dates. The type and reason stay private." actions={<MonthPicker month={month} onChange={setMonth} allowFuture />}>
      <Notice error={error} className="mb-3" />
      <div className="grid grid-cols-7 gap-1.5">
        {days.slice(0, 7).map((_, i) => <p key={i} className="pb-1 text-center text-[11px] text-ink-3">{['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'][i]}</p>)}
        {Array.from({ length: lead }, (_, i) => <span key={`x${i}`} />)}
        {days.map((d) => {
          const away = data.away.filter((a) => a.fromDate <= d && a.toDate >= d)
          const holiday = data.holidays.filter((h) => h.date === d)
          return (
            <div key={d} className={`min-h-[84px] rounded-ctl p-2 ${holiday.length ? 'bg-sage' : 'bg-canvas'}`}>
              <p className={`text-xs tabular-nums ${d === today() ? 'font-semibold text-accent' : 'text-ink-2'}`}>{Number(d.slice(8))}</p>
              {holiday.map((h) => <p key={h.id} className="truncate text-[11px] font-medium text-sage-ink" title={h.name}>{h.name}</p>)}
              {away.slice(0, 3).map((a) => <p key={a.id} className="truncate text-[11px] text-ink" title={a.employee.name}>{a.employee.name}{a.halfDay ? ' ½' : ''}</p>)}
              {away.length > 3 ? <p className="text-[11px] text-ink-2">{away.length - 3} more</p> : null}
            </div>
          )
        })}
      </div>
    </Card>
  )
}

function Leave() {
  const { me, can } = useViewer()
  const team = can('team')
  const hr = can('hr')
  const tabs = [me.employeeId && ['mine', 'Mine'], team && ['team', 'Team'], ['calendar', 'Calendar']].filter(Boolean)
  const [tab, setTab] = useState(() => { const t = new URLSearchParams(window.location.search).get('tab'); return tabs.some(([k]) => k === t) ? t : tabs[0][0] })
  const [asking, setAsking] = useState(false)
  const balances = useLoad(() => (me.employeeId ? peopleApi.leave.balances() : Promise.resolve([])), [])
  const types = useLoad(() => peopleApi.leaveTypes.list(), [])
  const list = useLoad(() => (tab === 'calendar' ? Promise.resolve([]) : peopleApi.leave.list({ scope: tab === 'mine' ? 'mine' : hr ? undefined : 'team' })), [tab])
  const reload = () => { list.reload(); balances.reload() }
  const { busy, error, run } = useAction(reload)
  const canCancel = (r) => r.status === 'pending' || (r.status === 'approved' && (hr || r.fromDate > today()))
  const label = (t) => { const b = (balances.data || []).find((x) => x.id === t.id); return b?.available != null ? `${t.name} (${b.available} left)` : t.name }

  const columns = [
    tab === 'team' && { key: 'employee', title: 'Person', render: (e) => <PersonCell person={e} href={`/people/${e.id}`} /> },
    { key: 'leaveType', title: 'Type', render: (t) => t?.name || '–' },
    { key: 'fromDate', title: 'Dates', render: (_, r) => dateRange(r.fromDate, r.toDate) },
    { key: 'days', title: 'Days', render: (d) => Number(d) },
    { key: 'reason', title: 'Reason', render: (v, r) => <div className="max-w-xs"><p>{v || '–'}</p>{r.decisionNote ? <p className="text-xs text-ink-2">Reply: {r.decisionNote}</p> : null}</div> },
    { key: 'status', title: 'Status', render: (s) => <StatusBadge status={s} map={REQUEST_STATUS} /> },
    { key: 'act', title: '', render: (_, r) => ((tab === 'mine' || hr) && canCancel(r) ? <Button size="sm" variant="ghost" rounded="pill" disabled={Boolean(busy)} onClick={() => window.confirm('Cancel this leave?') && run('cancel', () => peopleApi.leave.cancel(r.id))}>Cancel</Button> : null) },
  ].filter(Boolean)

  return (
    <Page title="Leave" subtitle="Time off, balances and who is away." breadcrumb={[{ label: 'Time' }, { label: 'Leave' }]} actions={me.employeeId || hr ? <Button rounded="pill" onClick={() => setAsking(true)}>Ask for leave</Button> : null}>
      <Notice error={error || list.error || balances.error} />
      <TabsWithActions variant="pill" tabs={tabs.map(([key, l]) => ({ key, label: l }))} activeTab={tab} onTabChange={setTab} />
      {tab === 'mine' ? <KpiRow>{(balances.data || []).map((b) => <KPICard key={b.id} title={b.name} value={b.available ?? b.used} subtitle={b.available == null ? 'Days taken this year' : [plural(b.used, 'day') + ' used', b.pending && `${b.pending} waiting`].filter(Boolean).join(', ')} progress={ratioPercent(b.available, b.granted ? b.granted + (b.carried || 0) : 0)} />)}</KpiRow> : null}
      {tab === 'calendar' ? <Calendar /> : <DataTable columns={columns} rows={list.data} loading={list.loading} empty={<EmptyState icon={CalendarDays} title="No leave requests" description={tab === 'mine' ? 'Ask for leave and your manager gets it right away.' : 'Requests from your team show up here.'} />} />}
      <FormModal open={asking && {}} title="Ask for leave" submitLabel="Send request"
        fields={[
          hr && { name: 'employee', label: 'For', type: 'person', default: me.employeeId, required: true, wide: true },
          { name: 'leaveType', label: 'Type', type: 'select', numeric: true, required: true, wide: true, placeholder: 'Choose a type', options: (types.data || []).filter((t) => t.active).map((t) => [t.id, hr ? t.name : label(t)]) },
          { name: 'fromDate', label: 'First day', type: 'date', required: true },
          { name: 'toDate', label: 'Last day', type: 'date', hint: 'Leave empty for one day.', show: (v) => !v.halfDay },
          { name: 'halfDay', label: 'Half day', type: 'checkbox' },
          { name: 'reason', label: 'Reason', type: 'textarea', rows: 2 },
        ].filter(Boolean)}
        onClose={() => setAsking(false)} onSubmit={peopleApi.leave.request} onDone={() => { setAsking(false); reload() }} />
    </Page>
  )
}

export default screen('self', 'Leave', Leave)
