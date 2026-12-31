import { clsx } from 'clsx'
import { loadState } from './capacityUtils'

const FILL = { ok: 'bg-sage-ink/60', full: 'bg-sand-ink/70', over: 'bg-rose-ink' }

/**
 * Thin filled-vs-available bar. Colour follows the load: green has room, amber nearly full, red over.
 * Pass `fill` where more is not worse (logged hours).
 */
export default function LoadBar({ allocated, capacity, track = 'bg-canvas-2', fill, className }) {
  const pct = capacity > 0 ? Math.min(100, (allocated / capacity) * 100) : allocated > 0 ? 100 : 0
  return (
    <div className={clsx('h-1.5 w-full overflow-hidden rounded-full', track, className)} aria-hidden>
      <div
        className={clsx('h-full rounded-full transition-[width] duration-300 motion-reduce:transition-none', fill || FILL[loadState(allocated, capacity)])}
        style={{ width: `${pct}%` }}
      />
    </div>
  )
}
