'use client'

import { CHART } from './chartTokens'

/** Quiet chart well — matches manager lead-assignment donut cards. */
export function DashboardChartCanvas({ children, className = '' }) {
  return (
    <div
      className={`relative flex h-full min-h-0 w-full flex-col overflow-hidden rounded-card bg-canvas/60 px-3 py-4 ${className}`}
    >
      <div className="relative min-h-[12rem] flex-1">{children}</div>
    </div>
  )
}

/** Categorical series colours for dashboard charts: orange first, then Fudge Minimal tints. */
export const PRIMARY_ORANGE_SHADES = [
  CHART.accent,
  CHART.accentMid,
  CHART.sandInk,
  CHART.skyInk,
  CHART.sageInk,
  CHART.roseInk,
  CHART.hatch,
  CHART.ink2,
]

/** Fills light enough to need dark initials/labels on top. */
export const LIGHT_CHART_FILLS = new Set([CHART.accentMid, CHART.hatch])
