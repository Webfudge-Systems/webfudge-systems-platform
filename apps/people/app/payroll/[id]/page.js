'use client'

import { use, useState } from 'react'
import { useRouter } from 'next/navigation'
import { Badge, Button, Card, KPICard, TabsWithActions } from '@webfudge/ui'
import { DataTable, Facts, KpiRow, Loading, Notice, Page, PersonCell, Rows, StatusBadge, screen } from '../../../components/shared'
import { peopleApi } from '../../../lib/api'
import { CHECK_LEVEL, RUN_STATUS } from '../../../lib/constants'
import { dateTime, downloadCsv, money, monthLabel, plural, shortMoney } from '../../../lib/format'
import { useAction, useLoad } from '../../../lib/useLoad'

function Run({ id }) {
  const router = useRouter()
  const { data: run, error, reload } = useLoad(() => peopleApi.runs.get(id), [id])
  const [tab, setTab] = useState('people')
  const [note, setNote] = useState('')
  const act = useAction(reload)
  const file = useAction()
  if (!run) return <Page title="Payroll" showBack>{error ? <Notice error={error} /> : <Loading />}</Page>
  const t = run.totals || {}
  const checks = [...(run.checks || [])].sort((a, b) => Object.keys(CHECK_LEVEL).indexOf(a.level) - Object.keys(CHECK_LEVEL).indexOf(b.level)).map((c, i) => ({ ...c, id: i }))
  const errors = checks.filter((c) => c.level === 'error').length
  const draft = run.status === 'draft'
  const busy = Boolean(act.busy || file.busy)
  const month = monthLabel(run.month)
  const download = (kind) => file.run(kind, async () => {
    const f = await peopleApi.runs.export(id, kind)
    downloadCsv(f.filename, f.csv)
    setNote(f.skipped ? `${plural(f.skipped, 'person is', 'people are')} not in the bank file because bank details are missing or there is nothing to pay.` : '')
  })

  return (
    <Page title={month} subtitle={draft ? 'Check the draft, then approve it.' : `Approved by ${run.approvedBy || 'an admin'} on ${dateTime(run.approvedAt)}`} showBack breadcrumb={[{ label: 'Pay' }, { label: 'Payroll', href: '/payroll' }, { label: month }]}
      actions={<>
        {draft ? <Button variant="ghost" rounded="pill" className="!text-rose-ink" disabled={busy} onClick={() => window.confirm(`Delete the draft for ${month}?`) && file.run('delete', async () => { await peopleApi.runs.remove(id); router.push('/payroll') })}>Delete draft</Button> : <Button variant="secondary" rounded="pill" disabled={busy} onClick={() => download('bank')}>Bank file</Button>}
        {draft ? <Button loading={act.busy === 'recalculate'} variant="secondary" rounded="pill" disabled={busy} onClick={() => act.run('recalculate', () => peopleApi.runs.recalculate(id))}>{act.busy === 'recalculate' ? 'Working…' : 'Recalculate'}</Button> : null}
        {draft ? <Button loading={act.busy === 'approve'} rounded="pill" disabled={busy || errors > 0} onClick={() => window.confirm(`Approve ${month}? The numbers are locked and everyone gets their payslip.`) && act.run('approve', () => peopleApi.runs.approve(id))}>{act.busy === 'approve' ? 'Approving…' : 'Approve'}</Button> : null}
        {run.status === 'approved' ? <Button rounded="pill" disabled={busy} onClick={() => window.confirm(`Mark ${month} as paid? Do this after the bank transfer.`) && act.run('paid', () => peopleApi.runs.paid(id))}>Mark as paid</Button> : null}
      </>}>
      <div><StatusBadge status={run.status} map={RUN_STATUS} /></div>
      <Notice error={error || act.error || file.error} /><Notice tone="warning">{note}</Notice>
      <KpiRow>
        <KPICard title="Net pay" value={shortMoney(t.netPay)} valueTitle={money(t.netPay)} subtitle={plural(t.employees || 0, 'person', 'people')} />
        <KPICard title="Gross" value={shortMoney(t.gross)} valueTitle={money(t.gross)} />
        <KPICard title="Deductions" value={shortMoney(t.deductions)} valueTitle={money(t.deductions)} subtitle={`${money(t.tds)} income tax`} />
        <KPICard title="Company cost" value={shortMoney(t.employerCost)} valueTitle={money(t.employerCost)} subtitle="With employer PF and ESI" />
      </KpiRow>
      <TabsWithActions variant="pill" activeTab={tab} onTabChange={setTab} tabs={[{ key: 'people', label: 'People', badge: run.payslips.length }, { key: 'checks', label: 'Checks', badge: checks.length }, { key: 'accounts', label: 'Dues and accounts' }]} />
      {tab === 'people' ? <DataTable rows={run.payslips} pageSize={50} onRowClick={(p) => router.push(`/payslips/${p.id}`)} columns={[
        { key: 'employee', title: 'Person', render: (e) => <PersonCell person={e} subtitle={e?.code} /> },
        { key: 'breakdown', title: 'Paid days', render: (b) => `${b.paidDays} of ${b.daysInMonth}` },
        { key: 'gross', title: 'Gross', render: money }, { key: 'deductions', title: 'Deductions', render: money }, { key: 'reimbursements', title: 'Expenses', render: money },
        { key: 'netPay', title: 'Net pay', render: (v) => <span className="font-semibold text-ink">{money(v)}</span> },
      ]} /> : null}
      {tab === 'checks' ? <Card title="Things to check" subtitle="Compared with last month, attendance, leave and bank details."><Rows items={checks} empty="Nothing unusual in this run.">{(c) => <><div className="min-w-0"><p className="text-sm font-semibold text-ink">{c.employee?.name}</p><p className="text-xs text-ink-2">{c.message}</p></div><Badge variant={CHECK_LEVEL[c.level][1]}>{CHECK_LEVEL[c.level][0]}</Badge></>}</Rows></Card> : null}
      {tab === 'accounts' ? (
        <div className="grid gap-4 lg:grid-cols-2">
          <Card title="To pay the government" subtitle="Employee and employer share together." actions={<Button size="sm" variant="secondary" rounded="pill" disabled={busy} onClick={() => download('register')}>Download register</Button>}>
            <Facts items={[['Provident fund', money(t.pf + t.employerPf)], ['ESI', money(t.esi + t.employerEsi)], ['Professional tax', money(t.pt)], ['Income tax (TDS)', money(t.tds)]]} />
          </Card>
          <Card title="Accounting entry" subtitle="Give this to your accountant or import it." actions={<Button size="sm" variant="secondary" rounded="pill" disabled={busy} onClick={() => download('journal')}>Download entry</Button>}>
            <Rows items={(run.journal || []).map((l) => ({ ...l, id: l.account }))}>{(l) => <><span className="text-sm text-ink">{l.account}</span><span className="text-sm tabular-nums text-ink">{money(l.debit || l.credit)} <span className="text-xs text-ink-2">{l.debit ? 'debit' : 'credit'}</span></span></>}</Rows>
          </Card>
        </div>
      ) : null}
    </Page>
  )
}
const Screen = screen('payroll', 'Payroll', Run)

export default function RunPage({ params }) {
  const { id } = typeof params?.then === 'function' ? use(params) : params
  return <Screen id={id} />
}
