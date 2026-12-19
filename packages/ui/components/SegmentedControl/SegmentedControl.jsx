'use client'

import { clsx } from 'clsx'

/**
 * Quiet segmented control: neutral track, orange pill only on the active option.
 * Use for tab-like switches and view toggles that sit inside a page (not for navigation).
 *
 * @param {{ value: string, label: React.ReactNode, count?: number }[]} options
 */
export function SegmentedControl({ options = [], value, onChange, size = 'md', className, 'aria-label': ariaLabel }) {
  return (
    <div
      role="tablist"
      aria-label={ariaLabel}
      className={clsx('inline-flex items-center gap-0.5 rounded-pill bg-canvas p-1', className)}
    >
      {options.map((opt) => {
        const active = opt.value === value
        return (
          <button
            key={opt.value}
            type="button"
            role="tab"
            aria-selected={active}
            onClick={() => onChange?.(opt.value)}
            className={clsx(
              'inline-flex items-center gap-1.5 rounded-pill font-medium transition-colors',
              size === 'sm' ? 'px-3 py-1 text-xs' : 'px-4 py-1.5 text-sm',
              active ? 'bg-accent text-white' : 'text-ink-2 hover:text-ink'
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
