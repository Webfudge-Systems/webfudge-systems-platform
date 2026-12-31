'use client'

import { clsx } from 'clsx'
import { useSlidingPill } from '../../hooks/useMotion'
import { SlidingPill } from './SlidingPill'

/**
 * Small filter or option switch that sits beside other controls or inside a card or form: cream track,
 * black active option. Which control to use:
 * - changes what the page shows -> `TabsWithActions` (large, black)
 * - narrows or adjusts what is already there -> this
 * - same data in another layout -> `ViewToggleGroup` (icons, orange)
 * - swaps the whole home dashboard, in the page header -> `HomeViewSwitcher` (orange)
 *
 * Leave `pillClassName` alone unless this switches layout or time scale (then `bg-accent`).
 *
 * @param {{ value: string, label: React.ReactNode, count?: number }[]} options
 */
export function SegmentedControl({ options = [], value, onChange, size = 'sm', className, pillClassName = 'bg-ink', 'aria-label': ariaLabel }) {
  const pill = useSlidingPill(value)
  return (
    <div
      ref={pill.trackRef}
      role="tablist"
      aria-label={ariaLabel}
      className={clsx('relative inline-flex max-w-full items-center gap-0.5 overflow-x-auto rounded-pill bg-canvas p-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden', className)}
    >
      <SlidingPill pill={pill} className={pillClassName} />
      {options.map((opt) => {
        const active = opt.value === value
        return (
          <button
            key={opt.value}
            type="button"
            role="tab"
            aria-selected={active}
            data-active={active}
            onClick={() => onChange?.(opt.value)}
            className={clsx(
              'relative inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-pill font-medium transition-colors',
              size === 'sm' ? 'px-3 py-1 text-xs' : 'px-4 py-1.5 text-sm',
              active ? clsx('text-white', !pill.ready && pillClassName) : 'text-ink-2 hover:text-ink'
            )}
          >
            {opt.label}
            {opt.count != null ? (
              <span className={clsx('text-[11px] tabular-nums', active ? 'text-white/80' : 'text-ink-3')}>{opt.count}</span>
            ) : null}
          </button>
        )
      })}
    </div>
  )
}

export default SegmentedControl
