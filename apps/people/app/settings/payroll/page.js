'use client'

import { useState } from 'react'
import { Card, PlanGate } from '@webfudge/ui'
import { Form } from '../../../components/form'
import { Loading, Notice } from '../../../components/shared'
import { peopleApi } from '../../../lib/api'
import { useLoad } from '../../../lib/useLoad'

const pct = (name, label, extra) => ({ name, label: `${label} (%)`, type: 'number', min: 0, max: 100, step: '0.01', ...extra })

function Rules() {
  const { data, error } = useLoad(() => peopleApi.settings.get(), [])
  const [saved, setSaved] = useState(false)
  if (!data) return error ? <Notice error={error} /> : <Loading />
  return (
    <div className="space-y-4">
      <Notice tone="warning">These rates are starting values. Ask your accountant to check them before your first real payroll and whenever the law changes.</Notice>
      {data.encryptionReady ? null : <Notice tone="warning">Bank details and PAN cannot be saved yet: the server needs its encryption key (PEOPLE_DATA_KEY).</Notice>}
      <Card title="Payroll rules" subtitle="New salaries use these. A draft run picks up changes when you recalculate it.">
        <Form
          initial={data.payroll}
          fields={[
            pct('basicPct', 'Basic, share of monthly cost'), pct('hraPct', 'House rent allowance, share of basic'),
            { name: 'pfEnabled', label: 'Provident fund', type: 'checkbox' }, pct('pfPct', 'PF rate', { show: (v) => v.pfEnabled }), { name: 'pfWageCeiling', label: 'PF is worked out on up to (₹ a month)', type: 'number', min: 0, show: (v) => v.pfEnabled },
            { name: 'esiEnabled', label: 'ESI', type: 'checkbox' }, pct('esiEmployeePct', 'ESI, employee', { show: (v) => v.esiEnabled }), pct('esiEmployerPct', 'ESI, employer', { show: (v) => v.esiEnabled }), { name: 'esiGrossCeiling', label: 'ESI applies up to (₹ gross a month)', type: 'number', min: 0, show: (v) => v.esiEnabled },
            { name: 'ptState', label: 'Professional tax', type: 'select', options: data.ptStates.map((s) => [s.value, s.label]) },
            { name: 'tdsEnabled', label: 'Withhold income tax', type: 'checkbox' },
            { name: 'attendanceBased', label: 'Days without attendance or leave are unpaid', type: 'checkbox', hint: 'Off: they are paid, and payroll shows a note.' },
          ]}
          onSubmit={(payroll) => peopleApi.settings.save({ payroll })} onDone={() => setSaved(true)}
        />
        {saved ? <Notice tone="success" className="mt-4">Saved.</Notice> : null}
      </Card>
    </div>
  )
}

export default function PayrollRulesPage() {
  return <PlanGate feature="people.payroll"><Rules /></PlanGate>
}
