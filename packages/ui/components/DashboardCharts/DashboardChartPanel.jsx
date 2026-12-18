'use client'

import { ArrowUpRight } from 'lucide-react'
import { LoadingSpinner } from '../../feedback'
import { DashboardChartCanvas } from './dashboardChartCanvas'

/**
 * Reusable chart card shell — matches existing Sales Analytics panel styling.
 */
export default function DashboardChartPanel({
  title,
  subtitle,
  icon: Icon,
  children,
  loading = false,
  className = '',
  chartClassName = 'h-60',
  fullHeight = false,
  /** When true, chart area uses orange gradient canvas (manager-style). */
  brandChart = false,
}) {
  return (
    <div
      className={`rounded-card bg-white p-5 shadow-card ${
        fullHeight ? 'flex h-full min-h-0 flex-col' : ''
      } ${className}`}
    >
      <div className="mb-4 flex shrink-0 items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 className="text-base font-semibold text-ink">{title}</h3>
          {subtitle ? <p className="mt-0.5 text-xs text-ink-3">{subtitle}</p> : null}
        </div>
        {Icon ? (
          <span
            className="grid h-8 w-8 shrink-0 place-items-center rounded-full border border-line bg-white text-ink"
            aria-hidden
          >
            <ArrowUpRight className="h-3.5 w-3.5" strokeWidth={1.8} />
          </span>
        ) : null}
      </div>
      <div
        className={`w-full min-w-0 ${
          brandChart
            ? fullHeight
              ? 'min-h-[15rem] flex-1'
              : chartClassName
            : `p-1 ${fullHeight ? 'min-h-[15rem] flex-1' : ''} ${chartClassName}`
        }`}
      >
        {loading ? (
          <div
            className={`flex items-center justify-center ${
              brandChart ? 'h-full min-h-[15rem]' : 'h-full'
            }`}
          >
            <LoadingSpinner size="md" />
          </div>
        ) : brandChart ? (
          <DashboardChartCanvas className={fullHeight ? 'h-full min-h-[15rem]' : chartClassName}>
            {children}
          </DashboardChartCanvas>
        ) : (
          children
        )}
      </div>
    </div>
  )
}

export function DashboardChartEmpty({ message }) {
  return (
    <div className="flex h-full items-center justify-center rounded-ctl bg-canvas px-4 text-center text-sm text-ink-3">
      {message}
    </div>
  )
}

export const DASHBOARD_CHART_ACCENT = '#F5630F'
