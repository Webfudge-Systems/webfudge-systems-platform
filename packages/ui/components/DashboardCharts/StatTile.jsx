import { AnimatedValue } from '../AnimatedValue'

const PILLS = {
  accent: 'bg-accent text-white',
  ink: 'bg-ink text-white',
  neutral: 'bg-white text-ink-2',
}

/** Small tinted figure for inside a card: label, optional corner pill, big number. */
export default function StatTile({ label, value, pill, pillTone = 'neutral', className = '' }) {
  return (
    <div className={`flex flex-col gap-3 rounded-ctl bg-canvas p-3.5 ${className}`}>
      <div className="flex items-start justify-between gap-2">
        <p className="text-xs text-ink-2">{label}</p>
        {pill ? (
          <span className={`shrink-0 rounded-pill px-2 text-[11px] font-semibold leading-5 tabular-nums ${PILLS[pillTone]}`}>
            {pill}
          </span>
        ) : null}
      </div>
      <p className="text-[28px] font-semibold leading-none tracking-[-0.03em] tabular-nums text-ink">
        <AnimatedValue value={value} />
      </p>
    </div>
  )
}
