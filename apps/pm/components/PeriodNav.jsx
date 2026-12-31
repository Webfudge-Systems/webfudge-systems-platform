'use client'

import { ChevronLeft, ChevronRight } from 'lucide-react'
import { Button } from '@webfudge/ui'

/** Step back and forward through weeks or months, with a way back to the current one. */
export default function PeriodNav({ unit, label, onPrevious, onNext, onCurrent }) {
  return (
    <div className="flex items-center gap-1" role="group" aria-label={unit === 'month' ? 'Month' : 'Week'}>
      <Button variant="ghost" size="sm" className="!h-9 !w-9 !p-0" onClick={onPrevious} aria-label={`Previous ${unit}`}>
        <ChevronLeft className="h-4 w-4" />
      </Button>
      <Button variant="ghost" size="sm" className="!h-9 !w-9 !p-0" onClick={onNext} aria-label={`Next ${unit}`}>
        <ChevronRight className="h-4 w-4" />
      </Button>
      <span className="ml-1 whitespace-nowrap text-sm font-semibold tabular-nums text-ink">{label}</span>
      {onCurrent ? (
        <Button variant="muted" size="sm" rounded="pill" className="ml-2" onClick={onCurrent}>
          This {unit}
        </Button>
      ) : null}
    </div>
  )
}
