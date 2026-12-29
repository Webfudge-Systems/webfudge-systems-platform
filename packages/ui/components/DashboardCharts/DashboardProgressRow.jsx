'use client'

import { Avatar } from '../Avatar'

/**
 * Avatar list row: round avatar, name, sub text, right-aligned soft pill, thin progress.
 * Progress is neutral; pass `highlight` for the one row that should carry the orange accent.
 */
export default function DashboardProgressRow({
  label,
  meta,
  pill,
  percent = 0,
  avatarFallback,
  avatarClassName = 'bg-canvas text-ink-2',
  avatarSrc,
  highlight = false,
  showProgress = true,
  pillClassName,
}) {
  const value = Math.max(0, Math.min(100, Number(percent) || 0))

  return (
    <div className="flex items-center gap-3">
      <Avatar
        size="sm"
        src={avatarSrc || undefined}
        fallback={avatarFallback}
        alt={label}
        className={`!h-9 !w-9 shrink-0 text-xs font-semibold ${avatarClassName}`}
      />
      <div className="min-w-0 flex-1">
        <div className="flex items-center justify-between gap-2">
          <div className="min-w-0">
            <p className="truncate text-sm font-semibold text-ink" title={label}>
              {label}
            </p>
            {meta ? <p className="truncate text-xs text-ink-3">{meta}</p> : null}
          </div>
          {pill ? (
            <span
              className={`shrink-0 rounded-pill px-2.5 py-1 text-[11px] font-semibold tabular-nums ${
                pillClassName || (highlight ? 'bg-accent-soft text-accent' : 'bg-canvas text-ink-2')
              }`}
            >
              {pill}
            </span>
          ) : null}
        </div>
        {showProgress ? (
          <div className="mt-1.5 h-1 overflow-hidden rounded-pill bg-canvas-2">
            <div
              className={`fudge-grow-x h-full rounded-pill transition-[width] duration-500 ${
                highlight ? 'bg-accent' : 'bg-ink-3'
              }`}
              style={{ width: `${Math.max(value, value > 0 ? 3 : 0)}%` }}
              role="progressbar"
              aria-valuenow={value}
              aria-valuemin={0}
              aria-valuemax={100}
              aria-label={`${label} progress`}
            />
          </div>
        ) : null}
      </div>
    </div>
  )
}

/** Kept for existing imports: callers decide `highlight` themselves now. */
export function progressBarColorForValue(value) {
  return Number(value) >= 70 ? 'orange' : 'neutral'
}
