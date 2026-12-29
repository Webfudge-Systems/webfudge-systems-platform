'use client'

import { useEffect, useState } from 'react'
import { Button, Card, UpgradePrompt, usePlanFeature } from '@webfudge/ui'
import { Facts, FormModal, NameCell, Notice, Rows } from './shared'
import { peopleApi } from '../lib/api'
import { longDate, money, thisMonth } from '../lib/format'
import { useLoad } from '../lib/useLoad'

const PARTS = [['basic', 'Basic'], ['hra', 'House rent allowance'], ['special', 'Special allowance'], ['gross', 'Gross a month'], ['employerPf', 'Employer PF'], ['employerEsi', 'Employer ESI']]
const parts = (c) => PARTS.filter(([k]) => c?.[k]).map(([k, label]) => [label, money(c[k])])

/** Monthly split of a yearly amount, worked out by the server so it always matches payroll. */
function Preview({ employee, annualCtc }) {
  const [split, setSplit] = useState(null)
  useEffect(() => {
    setSplit(null)
    if (!(Number(annualCtc) > 0)) return undefined
    let live = true
    const t = setTimeout(() => peopleApi.salaries.preview({ employee, annualCtc: Number(annualCtc) }).then((s) => live && setSplit(s)).catch(() => {}), 350)
    return () => { live = false; clearTimeout(t) }
  }, [employee, annualCtc])
  return split ? <div className="rounded-ctl bg-canvas p-4"><Facts items={parts(split)} columns="grid-cols-2 sm:grid-cols-3" /></div> : null
}

export function SalaryModal({ open, employee, onClose, onDone }) {
  return (
    <FormModal
      open={open && {}} title={`Salary for ${employee?.name}`} submitLabel="Save salary"
      fields={[
        { name: 'annualCtc', label: 'Cost to company a year (₹)', type: 'number', required: true, min: 1, default: employee?.annualCtc },
        { name: 'effectiveFrom', label: 'Starts on', type: 'date', required: true, default: `${thisMonth()}-01`, hint: 'A date inside a month is paid by the day.' },
        { name: 'note', label: 'Note', wide: true, placeholder: 'Yearly review' },
      ]}
      onClose={onClose} onSubmit={(b) => peopleApi.salaries.set({ ...b, employee: employee.id })} onDone={onDone}
    >
      {(v) => <Preview employee={employee?.id} annualCtc={v.annualCtc} />}
    </FormModal>
  )
}

export default function SalaryCard({ employee, editable }) {
  const { data, error, reload } = useLoad(() => peopleApi.employees.salaries(employee.id), [employee.id])
  const [open, setOpen] = useState(false)
  const plan = usePlanFeature('people.payroll')
  const now = data?.[0]
  if (plan.ready && !plan.allowed && !data?.length) return <UpgradePrompt app="people" requiredTier={plan.requiredTier} isAdmin={plan.isAdmin} compact title="Payroll is on the Business plan" message="Salaries, payroll runs and payslips come with it." />
  return (
    <Card title="Salary" subtitle={now ? `From ${longDate(now.effectiveFrom)}` : undefined} actions={editable ? <Button size="sm" variant="secondary" rounded="pill" onClick={() => setOpen(true)}>{now ? 'Change salary' : 'Set salary'}</Button> : null}>
      <Notice error={error} />
      {now ? <Facts items={[['Cost to company a year', money(now.annualCtc)], ...parts(now.components)]} columns="grid-cols-2 lg:grid-cols-4" /> : <p className="text-sm text-ink-2">No salary set.</p>}
      {data?.length > 1 ? <div className="mt-4 border-t border-line pt-2"><Rows items={data.slice(1)}>{(s) => <><NameCell title={money(s.annualCtc)} subtitle={s.note} /><span className="text-xs text-ink-2">From {longDate(s.effectiveFrom)}</span></>}</Rows></div> : null}
      <SalaryModal open={open} employee={{ ...employee, annualCtc: now?.annualCtc }} onClose={() => setOpen(false)} onDone={() => { setOpen(false); reload() }} />
    </Card>
  )
}
