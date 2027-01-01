'use client'

import { Card } from '../Card'
import { KPICard } from '../KPICard'
import { CardSkeleton, ChartSkeleton, KPICardsRowSkeleton } from '../../feedback'

/** The outline of a report page below its toolbar. */
export function ReportSkeleton() {
  return (
    <>
      <KPICardsRowSkeleton />
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-3">
        <Card className="xl:col-span-2"><ChartSkeleton className="h-72" /></Card>
        <CardSkeleton lines={6} />
      </div>
      <CardSkeleton lines={5} />
    </>
  )
}

/** The top row of a report: KPICard props, plus `href` on a card that opens a page. Two by two until four fit without cutting a number. */
export function ReportKpis({ items, onOpen }) {
  return (
    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
      {items.map(({ href, ...k }) => <KPICard key={k.title} {...k} valueTitle={k.value} className="!p-[22px]" onClick={href ? () => onOpen(href) : undefined} />)}
    </div>
  )
}

/** One quiet line of a report card: name, a note under it, and its figure. */
export function ReportLine({ label, hint, value, tone = '' }) {
  return (
    <li className="flex items-center justify-between gap-4 py-3 first:pt-0 last:pb-0">
      <div className="min-w-0">
        <p className="truncate text-sm font-medium text-ink">{label}</p>
        {hint ? <p className="text-xs text-ink-2">{hint}</p> : null}
      </div>
      <span className={`shrink-0 text-[15px] font-semibold tabular-nums ${tone || 'text-ink'}`}>{value}</span>
    </li>
  )
}
export const ReportLines = ({ children }) => <ul className="divide-y divide-line">{children}</ul>
