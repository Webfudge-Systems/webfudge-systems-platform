'use client'

/**
 * Recharts bar tooltip — matches manager dashboard cards (LeadAssignment, LeadSources).
 */
export default function DashboardBarTooltip({
  active,
  payload,
  label,
  /** Noun after the count, e.g. "deals" or "leads". Omit for count only. */
  unit = '',
}) {
  if (!active || !payload?.length) return null
  const entry = payload[0]
  const row = entry?.payload
  const name = row?.name ?? label ?? '—'
  const raw = Number(entry?.value)
  const value = Number.isFinite(raw) ? raw : 0
  const unitText = typeof unit === 'function' ? unit(value, row, entry) : unit

  return (
    <div className="min-w-[9rem] rounded-xl bg-ink px-3 py-2.5 text-white shadow-[0_8px_24px_rgba(21,20,15,0.25)]">
      <p className="text-sm font-semibold text-white">{name}</p>
      <p className="mt-1 text-xs text-white/70">
        <span className="font-semibold tabular-nums text-white">{value}</span>
        {unitText ? (
          <>
            {' '}
            <span className="font-normal text-white/70">{unitText}</span>
          </>
        ) : null}
      </p>
    </div>
  )
}

/** Shared hover highlight for dashboard bar charts. */
export const DASHBOARD_BAR_TOOLTIP_CURSOR = { fill: 'rgba(21, 20, 15, 0.03)', radius: 10 }
