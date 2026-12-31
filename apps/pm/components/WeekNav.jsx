'use client'

import { ChevronLeft, ChevronRight } from 'lucide-react'
import { Button } from '@webfudge/ui'
import { addDays, dayLabel, mondayOf } from './capacity/capacityUtils'

/** Previous / next week, the dates shown, and a way back to this week. Used by Capacity and Timesheets. */
export default function WeekNav({ weekStart, weeks = 1, onChange }) {
  const end = addDays(weekStart, weeks * 7 - 1)
  return (
    <div className="flex items-center gap-1" role="group" aria-label="Week">
      <Button variant="ghost" size="sm" className="!h-9 !w-9 !p-0" onClick={() => onChange(addDays(weekStart, -7))} aria-label="Previous week">
        <ChevronLeft className="h-4 w-4" />
      </Button>
      <Button variant="ghost" size="sm" className="!h-9 !w-9 !p-0" onClick={() => onChange(addDays(weekStart, 7))} aria-label="Next week">
        <ChevronRight className="h-4 w-4" />
      </Button>
      <span className="ml-1 whitespace-nowrap text-sm font-semibold tabular-nums text-ink">
        {dayLabel(weekStart)} – {dayLabel(end, { day: 'numeric', month: 'short', year: 'numeric' })}
      </span>
      {weekStart !== mondayOf() ? (
        <Button variant="muted" size="sm" rounded="pill" className="ml-2" onClick={() => onChange(mondayOf())}>
          This week
        </Button>
      ) : null}
    </div>
  )
}
