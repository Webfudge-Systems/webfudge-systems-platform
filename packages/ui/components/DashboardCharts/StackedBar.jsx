const TONES = {
  accent: 'bg-accent',
  ink: 'bg-ink',
  muted: 'bg-ink-3/40',
}

/**
 * One rounded bar split into tones. `max` scales rows against each other.
 * @param {{ key: string, value: number, tone: 'accent'|'ink'|'muted' }[]} segments
 */
export default function StackedBar({ segments = [], max, className = '' }) {
  const total = segments.reduce((sum, s) => sum + s.value, 0)
  const scale = Math.max(max || total, 1)

  return (
    <div className={`h-2 overflow-hidden rounded-pill bg-canvas ${className}`} aria-hidden>
      <div className="fudge-grow-x flex h-full gap-0.5" style={{ width: `${(total / scale) * 100}%` }}>
        {segments.map((s) =>
          s.value > 0 ? <i key={s.key} className={`block h-full rounded-pill ${TONES[s.tone]}`} style={{ flex: s.value }} /> : null
        )}
      </div>
    </div>
  )
}

/** Dot + label + number for each tone, shown once above a list of StackedBars. */
export function StackedBarLegend({ items = [], className = '' }) {
  return (
    <div className={`flex flex-wrap gap-x-4 gap-y-1 text-xs text-ink-2 ${className}`}>
      {items.map((item) => (
        <span key={item.key} className="inline-flex items-center gap-1.5">
          <i className={`h-2 w-2 rounded-full ${TONES[item.tone]}`} aria-hidden />
          {item.label}
          {item.value != null ? <b className="font-semibold tabular-nums text-ink">{item.value}</b> : null}
        </span>
      ))}
    </div>
  )
}
