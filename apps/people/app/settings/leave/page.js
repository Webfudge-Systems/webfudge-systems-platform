'use client'

import { Badge } from '@webfudge/ui'
import RecordList from '../../../components/RecordList'
import { NameCell } from '../../../components/shared'
import { peopleApi } from '../../../lib/api'

export default function LeaveTypesPage() {
  return (
    <RecordList
      api={peopleApi.leaveTypes} noun="leave type" addLabel="Add leave type" editable emptyTitle="No leave types" emptyText="Add at least one so people can ask for leave."
      columns={[
        { key: 'name', title: 'Name', render: (n, t) => <NameCell title={n} subtitle={t.code} /> },
        { key: 'annualDays', title: 'Days a year', render: (d, t) => (t.paid ? Number(d) : '–') },
        { key: 'accrual', title: 'Given', render: (a) => (a === 'monthly' ? 'Month by month' : 'All at once') },
        { key: 'carryForwardMax', title: 'Carries over', render: (d) => (Number(d) ? `Up to ${Number(d)} days` : 'No') },
        { key: 'paid', title: 'Paid', render: (p) => (p ? 'Yes' : 'No') },
        { key: 'active', title: 'Status', render: (a) => <Badge variant={a ? 'success' : 'default'}>{a ? 'In use' : 'Off'}</Badge> },
      ]}
      fields={[
        { name: 'name', label: 'Name', required: true }, { name: 'code', label: 'Short code', required: true, maxLength: 8, placeholder: 'CL' },
        { name: 'annualDays', label: 'Days a year', type: 'number', min: 0, step: '0.5', default: 0 }, { name: 'accrual', label: 'Given', type: 'select', options: [['yearly', 'All at once'], ['monthly', 'Month by month']], default: 'yearly' },
        { name: 'carryForwardMax', label: 'Most days that carry over', type: 'number', min: 0, default: 0 },
        { name: 'paid', label: 'Paid leave', type: 'checkbox', default: true, hint: 'Unpaid leave lowers the salary of that month.' }, { name: 'active', label: 'In use', type: 'checkbox', default: true },
      ]}
    />
  )
}
