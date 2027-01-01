'use client'

import { Badge, Button, Card, KPICard, usePlan } from '@webfudge/ui'
import { getAppUrl, ratioPercent } from '@webfudge/utils'
import { KpiRow, Rows } from '../../../components/shared'
import { useViewer } from '../../../lib/viewer'

const FEATURES = [
  ['Employee records, leave, attendance, expenses, policies and helpdesk'],
  ['Payroll runs, payslips and bank file', 'people.payroll'],
  ['Team signals', 'people.signals'],
]

export default function BillingPage() {
  const plan = usePlan('people')
  const { can } = useViewer()
  const used = plan.usage.employees ?? 0
  const max = plan.limits.employees
  const has = (key) => !key || plan.internal || plan.features.includes(key)
  return (
    <div className="space-y-6">
      <KpiRow>
        <KPICard title="Plan" value={plan.internal ? 'Internal' : plan.tierLabel || '–'} subtitle="Fudge People" />
        <KPICard title="Employees" value={max ? `${used} of ${max}` : used} subtitle="People who left do not count" progress={ratioPercent(used, max)} />
      </KpiRow>
      <Card title="What your plan includes" subtitle="Billed per employee, with or without a Fudge OS login.">
        <Rows items={FEATURES.map(([label, key]) => ({ id: label, label, key }))}>
          {(f) => <><span className="text-sm text-ink">{f.label}</span><Badge variant={has(f.key) ? 'success' : 'warning'}>{has(f.key) ? 'Included' : 'Business plan'}</Badge></>}
        </Rows>
        {can('billing') ? <div className="mt-4"><Button as="a" href={`${getAppUrl('accounts')}/billing?app=people`} rounded="pill">Manage plan</Button></div> : <p className="mt-4 text-sm text-ink-2">Only the workspace owner can change the plan.</p>}
      </Card>
    </div>
  )
}
