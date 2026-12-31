'use client'

import PeriodNav from './PeriodNav'
import { addDays, dayLabel, mondayOf } from './capacity/capacityUtils'

/** Previous / next week, the dates shown, and a way back to this week. Used by Capacity and Timesheets. */
export default function WeekNav({ weekStart, weeks = 1, onChange }) {
  const end = addDays(weekStart, weeks * 7 - 1)
  return (
    <PeriodNav
      unit="week"
      label={`${dayLabel(weekStart)} – ${dayLabel(end, { day: 'numeric', month: 'short', year: 'numeric' })}`}
      onPrevious={() => onChange(addDays(weekStart, -7))}
      onNext={() => onChange(addDays(weekStart, 7))}
      onCurrent={weekStart !== mondayOf() ? () => onChange(mondayOf()) : null}
    />
  )
}
