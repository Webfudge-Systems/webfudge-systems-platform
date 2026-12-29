'use client'

import { use } from 'react'
import { Button, Card } from '@webfudge/ui'
import { Facts, Loading, Notice, Page, screen } from '../../../components/shared'
import { peopleApi } from '../../../lib/api'
import { money, monthLabel } from '../../../lib/format'
import { useLoad } from '../../../lib/useLoad'

function Lines({ title, rows, total }) {
  return (
    <div>
      <h3 className="text-sm font-semibold text-ink">{title}</h3>
      <ul className="mt-2 divide-y divide-line">
        {rows.map((r) => <li key={r.label} className="flex justify-between gap-4 py-2 text-sm text-ink"><span>{r.label}</span><span className="tabular-nums">{money(r.amount)}</span></li>)}
        <li className="flex justify-between gap-4 py-2 text-sm font-semibold text-ink"><span>Total</span><span className="tabular-nums">{money(total)}</span></li>
      </ul>
    </div>
  )
}

function Payslip({ id }) {
  const { data: s, error } = useLoad(() => peopleApi.payslips.get(id), [id])
  if (!s) return <Page title="Payslip" showBack>{error ? <Notice error={error} /> : <Loading />}</Page>
  const b = s.breakdown
  const e = s.employee
  return (
    <Page title={`Payslip, ${monthLabel(s.month)}`} subtitle={e.name} showBack breadcrumb={[{ label: 'Pay' }, { label: 'Payslip' }]} actions={<Button rounded="pill" onClick={() => window.print()}>Print or save as PDF</Button>}>
      {s.run?.status === 'draft' ? <Notice tone="warning">This is a draft. {e.name} cannot see it until the run is approved.</Notice> : null}
      <div data-print>
        <Card title={s.organizationName} subtitle={`Payslip for ${monthLabel(s.month)}`}>
          <div className="space-y-6">
            <Facts columns="grid-cols-2 lg:grid-cols-4" items={[['Name', e.name], ['Employee code', e.code], ['Job title', e.designation], ['Department', e.department], ['PAN', e.ids.pan], ['UAN', e.ids.uan], ['Bank account', e.ids.bankAccount], ['Paid days', `${b.paidDays} of ${b.daysInMonth}${b.lopDays ? `, ${b.lopDays} unpaid` : ''}`]]} />
            <div className="grid gap-8 md:grid-cols-2">
              <Lines title="Earnings" rows={b.earnings} total={s.gross} />
              <Lines title="Deductions" rows={b.deductions} total={s.deductions} />
            </div>
            <div className="flex flex-wrap items-end justify-between gap-4 rounded-ctl bg-canvas p-4">
              <div className="text-sm text-ink-2">{Number(s.reimbursements) ? <p>Includes {money(s.reimbursements)} of expense claims.</p> : null}<p>Employer also paid PF {money(b.employer.pf)} and ESI {money(b.employer.esi)}. Tax under the {b.regime} regime.</p></div>
              <div className="text-right"><p className="text-xs text-ink-2">Net pay</p><p className="text-[28px] font-semibold tabular-nums tracking-tight text-ink">{money(s.netPay)}</p></div>
            </div>
          </div>
        </Card>
      </div>
    </Page>
  )
}
const Screen = screen('self', 'Payslip', Payslip)

export default function PayslipPage({ params }) {
  const { id } = typeof params?.then === 'function' ? use(params) : params
  return <Screen id={id} />
}
