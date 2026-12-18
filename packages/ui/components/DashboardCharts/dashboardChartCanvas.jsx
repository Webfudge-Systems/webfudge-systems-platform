'use client'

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

/** Primary orange scale for dashboard charts (manager assignment donut family). */
export const PRIMARY_ORANGE_SHADES = [
  '#9a3412',
  '#c2410c',
  '#ea580c',
  '#FF7A20',
  '#fb923c',
  '#fdba74',
  '#fcd34d',
  '#f97316',
]
