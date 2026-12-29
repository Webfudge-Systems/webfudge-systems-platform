'use client'

import RecordList from '../../../components/RecordList'
import { peopleApi } from '../../../lib/api'
import { longDate, weekday } from '../../../lib/format'

export default function HolidaysPage() {
  return (
    <RecordList
      api={peopleApi.holidays} noun="holiday" addLabel="Add holiday" editable emptyTitle="No holidays yet" emptyText="Holidays do not use up leave and lower capacity in Fudge Work."
      columns={[{ key: 'name', title: 'Holiday', render: (n) => <span className="font-semibold text-ink">{n}</span> }, { key: 'date', title: 'Date', render: (d) => `${weekday(d)}, ${longDate(d)}` }, { key: 'location', title: 'For', render: (l) => l || 'Everyone' }]}
      fields={[{ name: 'name', label: 'Name', required: true }, { name: 'date', label: 'Date', type: 'date', required: true }, { name: 'location', label: 'Only for this location', wide: true, hint: 'Matches the location on the employee record. Leave empty for everyone.' }]}
    />
  )
}
