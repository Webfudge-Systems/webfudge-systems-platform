'use client'

import { useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { Avatar, Badge, Button, Card, KPICard, Modal, TabsWithActions } from '@webfudge/ui'
import { getAppUrl, ratioPercent } from '@webfudge/utils'
import { FileText, Trash2 } from 'lucide-react'
import EmployeeForm from './EmployeeForm'
import SalaryCard from './SalaryCard'
import { DataTable, EmptyState, Facts, FormModal, KpiRow, Loading, NameCell, Notice, Page, PersonCell, RowAction, Rows, StatusBadge } from './shared'
import { fileUrl, peopleApi } from '../lib/api'
import { ASSET_CATEGORY, DOCUMENT_KIND, EMPLOYEE_STATUS, EMPLOYMENT, GENDER, REGIME, REQUEST_STATUS, labelOf } from '../lib/constants'
import { dateRange, initials, longDate, money, plural, shortMoney } from '../lib/format'
import { useAction, useLoad } from '../lib/useLoad'
import { useViewer } from '../lib/viewer'

const ID_LABELS = [['pan', 'PAN'], ['aadhaar', 'Aadhaar'], ['uan', 'UAN'], ['esic', 'ESIC number'], ['bankName', 'Bank'], ['bankAccount', 'Account number'], ['bankIfsc', 'IFSC']]

function Identity({ e, hr, onDone }) {
  const [shown, setShown] = useState(null)
  const [editing, setEditing] = useState(false)
  const { busy, error, run } = useAction()
  const ids = shown || e.ids || {}
  return (
    <Card title="ID and bank details" subtitle="Encrypted. Every time someone shows them it is logged." actions={
      <div className="flex gap-2">
        {Object.keys(e.ids || {}).length ? <Button size="sm" variant="secondary" rounded="pill" disabled={Boolean(busy)} onClick={() => (shown ? setShown(null) : run('show', async () => setShown(await peopleApi.employees.reveal(e.id))))}>{shown ? 'Hide' : 'Show'}</Button> : null}
        {hr ? <Button size="sm" variant="secondary" rounded="pill" onClick={() => setEditing(true)}>Edit</Button> : null}
      </div>
    }>
      <Notice error={error} className="mb-3" />
      <Facts items={ID_LABELS.map(([k, label]) => [label, ids[k]])} />
      <FormModal
        open={editing && { ...e.ids }}
        title="ID and bank details" subtitle="A masked value stays as it is unless you type a new one."
        fields={ID_LABELS.map(([name, label]) => ({ name, label }))}
        onClose={() => setEditing(false)}
        onSubmit={(b) => peopleApi.employees.update(e.id, { ids: Object.fromEntries(Object.entries(b).map(([k, v]) => [k, v ?? ''])) })}
        onDone={() => { setEditing(false); setShown(null); onDone() }}
      />
    </Card>
  )
}

function Overview({ e, hr, own, onDone }) {
  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <Card title="Work">
        <Facts items={[['Employee code', e.code], ['Department', e.department?.name], ['Reports to', e.manager ? <Link key="m" className="text-accent hover:underline" href={`/people/${e.manager.id}`}>{e.manager.name}</Link> : null], ['Employment', labelOf(EMPLOYMENT, e.employmentType)], ['Joined', longDate(e.joinedOn)], e.relation && ['Shift', e.shift ? `${e.shift.name}, ${e.shift.startTime.slice(0, 5)} to ${e.shift.endTime.slice(0, 5)}` : 'Default work week'], ['Location', e.location], e.exitOn && ['Last working day', longDate(e.exitOn)]]} />
      </Card>
      <Card title="Contact">
        <Facts items={[['Work e-mail', e.workEmail], ['Phone', e.phone], (hr || own) && ['Personal e-mail', e.personalEmail], (hr || own) && ['Emergency contact', e.emergencyContact], (hr || own) && ['Address', e.address]]} />
      </Card>
      {hr || own ? <Card title="Personal and tax"><Facts items={[['Date of birth', longDate(e.dateOfBirth)], ['Gender', labelOf(GENDER, e.gender)], ['Tax regime', labelOf(REGIME, e.taxRegime)], ['Provident fund', e.pfEnabled === false ? 'Not enrolled' : 'Enrolled']]} /></Card> : null}
      {hr || own ? <Identity e={e} hr={hr} onDone={onDone} /> : null}
      <Card title="Team" subtitle={e.reports.length ? `${plural(e.reports.length, 'person', 'people')} reporting here.` : undefined}>
        <Rows items={e.reports} empty="Nobody reports to them.">{(r) => <PersonCell person={r} href={`/people/${r.id}`} />}</Rows>
      </Card>
      {e.skills.length ? <Card title="Skills"><div className="flex flex-wrap gap-2">{e.skills.map((s) => <Badge key={s}>{s}</Badge>)}</div></Card> : null}
    </div>
  )
}

function TimeOff({ e }) {
  const balances = useLoad(() => peopleApi.leave.balances(e.id), [e.id])
  const leave = useLoad(() => peopleApi.leave.list({ employee: e.id }), [e.id])
  return (
    <div className="space-y-6">
      <Notice error={balances.error || leave.error} />
      <KpiRow>{(balances.data || []).filter((b) => b.available != null).map((b) => <KPICard key={b.id} title={b.name} value={b.available} subtitle={`${b.used} used, ${b.pending} waiting`} />)}</KpiRow>
      <DataTable
        rows={leave.data} loading={leave.loading}
        columns={[{ key: 'leaveType', title: 'Type', render: (t) => t?.name || '–' }, { key: 'fromDate', title: 'Dates', render: (_, r) => dateRange(r.fromDate, r.toDate) }, { key: 'days', title: 'Days', render: (d) => Number(d) }, { key: 'reason', title: 'Reason', render: (v) => v || '–' }, { key: 'status', title: 'Status', render: (s) => <StatusBadge status={s} map={REQUEST_STATUS} /> }]}
        empty={<EmptyState title="No leave yet" description="Requests show up here." />}
      />
    </div>
  )
}

function Files({ e, hr }) {
  const [adding, setAdding] = useState(false)
  const q = { employee: e.id, ...(e.isMe && !hr ? { scope: 'mine' } : {}) }
  const docs = useLoad(() => peopleApi.documents.list(q), [e.id])
  const letters = useLoad(() => peopleApi.letters.list({ employee: e.id }), [e.id])
  const assets = useLoad(() => peopleApi.assets.list({ employee: e.id }), [e.id])
  const [reading, setReading] = useState(null)
  const { error, run } = useAction(docs.reload)
  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <Card title="Documents" subtitle="Only HR and this person see these." actions={<Button size="sm" rounded="pill" onClick={() => setAdding(true)}>Upload</Button>}>
        <Notice error={docs.error || error} className="mb-3" />
        <Rows items={docs.data} empty="No documents yet.">
          {(d) => <><NameCell title={<a className="hover:underline" href={fileUrl(d.url)} target="_blank" rel="noreferrer">{d.title}</a>} subtitle={`${labelOf(DOCUMENT_KIND, d.kind)} · ${longDate(d.createdAt)}`} />{hr ? <RowAction label={`Delete ${d.title}`} icon={Trash2} danger onClick={() => window.confirm(`Delete ${d.title}?`) && run('del', () => peopleApi.documents.remove(d.id))} /> : null}</>}
        </Rows>
      </Card>
      <Card title="Letters" subtitle="Issued by HR.">
        <Rows items={letters.data} empty="No letters yet.">
          {(l) => <><NameCell title={l.title} subtitle={longDate(l.issuedOn)} /><Button size="sm" variant="secondary" rounded="pill" onClick={() => setReading(l)}>Read</Button></>}
        </Rows>
      </Card>
      <Card title="Company assets">
        <Rows items={assets.data} empty="Nothing assigned.">
          {(a) => <><NameCell title={a.name} subtitle={[labelOf(ASSET_CATEGORY, a.category), a.tag].filter(Boolean).join(' · ')} /><span className="text-xs text-ink-2">Since {longDate(a.assignedOn)}</span></>}
        </Rows>
      </Card>
      <FormModal
        open={adding && {}} title="Upload a document" submitLabel="Upload"
        fields={[{ name: 'title', label: 'Name', required: true }, { name: 'kind', label: 'Type', type: 'select', options: DOCUMENT_KIND, default: 'id_proof' }, { name: 'file', label: 'File', type: 'file', required: true }]}
        onClose={() => setAdding(false)}
        onSubmit={({ file, ...b }) => peopleApi.documents.create({ ...b, url: file.url, fileId: file.id, employee: e.id })}
        onDone={() => { setAdding(false); docs.reload() }}
      />
      <LetterView letter={reading} onClose={() => setReading(null)} />
    </div>
  )
}

/** What the person is doing in Fudge Work and Fudge Grow over the last 30 days. */
function Activity({ e }) {
  const { data, error } = useLoad(() => peopleApi.employees.work(e.id), [e.id])
  if (!data) return error ? <Notice error={error} /> : <Loading />
  if (!data.hasLogin) return <Card><EmptyState title="No Fudge OS login" description="Tasks, hours and deals show here once this person can sign in." /></Card>
  const { work, grow } = data
  if (!work && !grow) return <Card><EmptyState title="Nothing connected yet" description="Tasks and hours come from Fudge Work, leads and deals from Fudge Grow." /></Card>
  return (
    <div className="space-y-6">
      {work ? (
        <section className="space-y-4" aria-label="Fudge Work">
          <div className="flex items-center justify-between"><h2 className="text-base font-semibold text-ink">Fudge Work</h2><a className="text-sm font-medium text-accent hover:underline" href={getAppUrl('pm')}>Open Work</a></div>
          <KpiRow>
            <KPICard title="Open tasks" value={work.openTasks} subtitle={work.overdue ? `${work.overdue} overdue` : 'None overdue'} />
            <KPICard title="Finished" value={work.completed30} subtitle="Last 30 days" />
            <KPICard title="Hours logged" value={work.hours30} subtitle="Last 30 days" />
            <KPICard title="Billable hours" value={work.billable30} progress={ratioPercent(work.billable30, work.hours30) ?? 0} />
          </KpiRow>
          <div className="grid gap-4 lg:grid-cols-2">
            <Card title="Where the time went"><Rows items={work.projects} empty="No hours logged in the last 30 days.">{(p) => <><span className="truncate text-sm text-ink">{p.name}</span><span className="text-sm tabular-nums text-ink">{Math.round(p.hours * 10) / 10}h</span></>}</Rows></Card>
            <Card title="Goals"><Rows items={work.goals} empty="No active goals.">{(g) => <><NameCell title={g.title} subtitle={g.periodLabel} /><Badge variant="info">{Math.round(Number(g.progress) || 0)}%</Badge></>}</Rows></Card>
          </div>
        </section>
      ) : null}
      {grow ? (
        <section className="space-y-4" aria-label="Fudge Grow">
          <div className="flex items-center justify-between"><h2 className="text-base font-semibold text-ink">Fudge Grow</h2><a className="text-sm font-medium text-accent hover:underline" href={getAppUrl('crm')}>Open Grow</a></div>
          <KpiRow>
            <KPICard title="Open leads" value={grow.openLeads} />
            <KPICard title="Open deals" value={grow.openDeals} subtitle={`${shortMoney(grow.pipeline)} in the pipeline`} />
            <KPICard title="Won" value={grow.won30} subtitle="Last 30 days" />
            <KPICard title="Won value" value={shortMoney(grow.wonValue30)} subtitle="Last 30 days" />
          </KpiRow>
        </section>
      ) : null}
    </div>
  )
}

function Payslips({ e }) {
  const { data, error, loading } = useLoad(() => peopleApi.payslips.list(e.id), [e.id])
  const router = useRouter()
  return <><Notice error={error} /><DataTable rows={data} loading={loading} onRowClick={(p) => router.push(`/payslips/${p.id}`)} columns={[{ key: 'month', title: 'Month' }, { key: 'gross', title: 'Gross', render: money }, { key: 'deductions', title: 'Deductions', render: money }, { key: 'netPay', title: 'Net pay', render: money }]} empty={<EmptyState title="No payslips yet" description="They appear when a payroll run is approved." />} /></>
}

export function LetterView({ letter, onClose }) {
  return (
    <Modal isOpen={Boolean(letter)} size="lg" title={letter?.title} onClose={onClose}>
      <div className="whitespace-pre-wrap text-sm leading-relaxed text-ink" data-print>{letter?.body}</div>
      <div className="mt-5 flex justify-end gap-2" data-noprint><Button variant="secondary" rounded="pill" onClick={onClose}>Close</Button><Button rounded="pill" onClick={() => window.print()}><FileText className="mr-2 h-4 w-4" />Print or save as PDF</Button></div>
    </Modal>
  )
}

export default function Profile({ id }) {
  const router = useRouter()
  const { me, can } = useViewer()
  const { data: e, error, reload } = useLoad(() => peopleApi.employees.get(id), [id])
  const [tab, setTab] = useState('overview')
  const [editing, setEditing] = useState(false)
  const [exiting, setExiting] = useState(null)
  const [done, setDone] = useState('')
  const { busy, error: actionError, run } = useAction()
  if (!e) return <Page title="Employee" showBack>{error ? <Notice error={error} /> : <Loading />}</Page>

  const hr = can('hr')
  const own = e.isMe
  const near = hr || own || e.relation === 'team'
  const tabs = [['overview', 'Overview'], near && ['time', 'Time off'], near && ['activity', 'Work and Grow'], (hr || own) && ['pay', 'Pay'], (hr || own) && ['files', 'Documents and assets']].filter(Boolean)
  const invite = () => run('invite', async () => { const r = await peopleApi.employees.invite(e.id); setDone(`Invitation sent to ${r.invited}.`) })
  const canFinish = can('access') && e.status === 'notice' && !own

  return (
    <Page
      title={e.name} subtitle={[e.designation, e.department?.name].filter(Boolean).join(', ') || e.code} showBack={!own}
      breadcrumb={own ? [{ label: 'My profile' }] : [{ label: 'Directory', href: '/people' }, { label: e.name }]}
      actions={<>
        {hr && !e.hasLogin && e.status !== 'exited' ? <Button loading={busy === 'invite'} variant="secondary" rounded="pill" disabled={Boolean(busy)} onClick={invite}>{busy === 'invite' ? 'Sending…' : 'Invite to Fudge OS'}</Button> : null}
        {hr && ['active', 'onboarding'].includes(e.status) && !own ? <Button variant="secondary" rounded="pill" onClick={() => setExiting('start')}>Start exit</Button> : null}
        {canFinish ? <Button variant="secondary" rounded="pill" onClick={() => setExiting('finish')}>Complete exit</Button> : null}
        {(hr || own) && e.status !== 'exited' ? <Button rounded="pill" onClick={() => setEditing(true)}>Edit</Button> : null}
      </>}
    >
      <div className="flex items-center gap-3"><Avatar size="xl" alt={e.name} fallback={initials(e.name)} /><StatusBadge status={e.status} map={EMPLOYEE_STATUS} />{near && !e.hasLogin ? <Badge>No login</Badge> : null}</div>
      <Notice error={error || actionError} /><Notice tone="success">{done}</Notice>
      {tabs.length > 1 ? <TabsWithActions variant="pill" tabs={tabs.map(([key, label]) => ({ key, label }))} activeTab={tab} onTabChange={setTab} /> : null}
      {tab === 'overview' ? <Overview e={e} hr={hr} own={own} onDone={reload} /> : null}
      {tab === 'time' ? <TimeOff e={e} /> : null}
      {tab === 'activity' ? <Activity e={e} /> : null}
      {tab === 'pay' ? <div className="space-y-6"><SalaryCard employee={e} editable={can('payroll') && e.status !== 'exited' && !(e.isMe && me.role === 'hr')} /><Payslips e={e} /></div> : null}
      {tab === 'files' ? <Files e={e} hr={hr} /> : null}

      <EmployeeForm open={editing && e} self={!hr} onClose={() => setEditing(false)} onDone={() => { setEditing(false); reload() }} />
      <FormModal
        open={exiting === 'start' && {}} title={`Start exit for ${e.name}`} subtitle="Creates the leaving checklist. Access stays on until the exit is completed." submitLabel="Start exit"
        fields={[{ name: 'exitOn', label: 'Last working day', type: 'date', required: true }, { name: 'exitReason', label: 'Reason' }]}
        onClose={() => setExiting(null)} onSubmit={(b) => peopleApi.employees.startExit(e.id, b)} onDone={() => { setExiting(null); reload() }}
      />
      <FormModal
        open={exiting === 'finish' && {}} title={`Complete exit for ${e.name}`} submitLabel="Complete exit"
        subtitle="Their open leads, deals, tasks and projects move to the person you choose, and every Fudge OS app closes for them right away."
        fields={e.hasLogin ? [{ name: 'transferTo', label: 'Hand open work to', type: 'person', exclude: e.id, loginOnly: true, required: true, wide: true }] : []}
        onClose={() => setExiting(null)} onSubmit={(b) => peopleApi.employees.completeExit(e.id, b)}
        onDone={(r) => { setExiting(null); setDone(r.accessRevoked ? 'Exit completed. Open work moved and access is off.' : 'Exit completed.'); reload() }}
      />
      {can('access') && e.status !== 'exited' && !own && tab === 'overview' ? <div><Button variant="ghost" size="sm" rounded="pill" className="!text-rose-ink" disabled={Boolean(busy)} onClick={() => window.confirm(`Delete the record of ${e.name}? This only works while there is no history.`) && run('delete', async () => { await peopleApi.employees.remove(e.id); router.push('/people') })}>Delete record</Button></div> : null}
    </Page>
  )
}
