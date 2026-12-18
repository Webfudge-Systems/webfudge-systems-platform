'use client'

/** Recharts tooltip must sit above the center label overlay. */
export const DONUT_TOOLTIP_WRAPPER_STYLE = { zIndex: 50, outline: 'none' }

export function DonutChartCenterLabel({ total, label = 'Leads' }) {
  return (
    <div className="flex h-[92px] w-[92px] flex-col items-center justify-center rounded-full bg-white">
      <p className="text-[28px] font-semibold leading-none tabular-nums tracking-[-0.02em] text-ink">
        {total}
      </p>
      <p className="mt-1 text-xs font-normal text-ink-3">
        {label}
      </p>
    </div>
  )
}

/**
 * Donut chart shell: center total behind chart (z-0) so hover tooltips are not clipped.
 */
export function DonutChartFrame({ total, centerLabel = 'Leads', children }) {
  return (
    <div className="relative mx-auto h-[200px] w-full max-w-[260px]">
      <div className="pointer-events-none absolute inset-0 z-0 flex items-center justify-center">
        <DonutChartCenterLabel total={total} label={centerLabel} />
      </div>
      <div className="relative z-10 h-full w-full">{children}</div>
    </div>
  )
}
