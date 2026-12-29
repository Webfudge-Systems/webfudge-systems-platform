'use client'

import RecordList from '../../../components/RecordList'
import { peopleApi } from '../../../lib/api'
import { WEEKDAYS } from '../../../lib/constants'

export default function ShiftsPage() {
  return (
    <RecordList
      api={peopleApi.shifts} noun="shift" addLabel="Add shift" editable emptyTitle="No shifts" emptyText="Shifts decide when a check-in counts as late."
      columns={[
        { key: 'name', title: 'Shift', render: (n) => <span className="font-semibold text-ink">{n}</span> },
        { key: 'startTime', title: 'Hours', render: (_, s) => `${s.startTime.slice(0, 5)} to ${s.endTime.slice(0, 5)}` },
        { key: 'graceMinutes', title: 'Late after', render: (m) => `${m} minutes` },
        { key: 'weeklyOffs', title: 'Days off', render: (d) => WEEKDAYS.filter(([n]) => (d || []).includes(n)).map(([, l]) => l).join(', ') || 'None' },
      ]}
      fields={[{ name: 'name', label: 'Name', required: true, wide: true }, { name: 'startTime', label: 'Starts', type: 'time', required: true, default: '09:30' }, { name: 'endTime', label: 'Ends', type: 'time', required: true, default: '18:30' }, { name: 'graceMinutes', label: 'Minutes before it counts as late', type: 'number', min: 0, max: 240, default: 15 }, { name: 'weeklyOffs', label: 'Days off', type: 'weekdays', default: [0] }]}
    />
  )
}
