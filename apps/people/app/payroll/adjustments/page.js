'use client'

import RecordList from '../../../components/RecordList'
import { PersonCell } from '../../../components/shared'
import { peopleApi } from '../../../lib/api'
import { money, monthLabel, thisMonth } from '../../../lib/format'
import { Badge } from '@webfudge/ui'

export default function AdjustmentsPage() {
  return (
    <RecordList
      api={peopleApi.adjustments} noun="item" addLabel="Add an item" editable
      emptyTitle="Nothing to add or deduct" emptyText="Bonuses, advances and recoveries go here and land in the next payroll."
      columns={[
        { key: 'employee', title: 'Person', render: (e) => <PersonCell person={e} /> },
        { key: 'label', title: 'What for' },
        { key: 'type', title: 'Type', render: (t) => <Badge variant={t === 'earning' ? 'success' : 'warning'}>{t === 'earning' ? 'Addition' : 'Deduction'}</Badge> },
        { key: 'amount', title: 'Amount a month', render: money },
        { key: 'startMonth', title: 'From', render: monthLabel },
        { key: 'months', title: 'Months' },
      ]}
      fields={[
        { name: 'employee', label: 'Person', type: 'person', required: true },
        { name: 'type', label: 'Type', type: 'select', options: [['earning', 'Addition'], ['deduction', 'Deduction']], default: 'earning' },
        { name: 'label', label: 'What for', required: true, placeholder: 'Festival bonus' },
        { name: 'amount', label: 'Amount a month (₹)', type: 'number', required: true, min: 1 },
        { name: 'startMonth', label: 'First month', type: 'month', required: true, default: thisMonth() },
        { name: 'months', label: 'For how many months', type: 'number', min: 1, max: 60, default: 1 },
      ]}
    />
  )
}
