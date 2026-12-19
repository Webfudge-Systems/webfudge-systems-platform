'use client'

import { clsx } from 'clsx'

/**
 * Segmented control for Personal / Sales / Manager dashboard views.
 */
export default function DashboardViewSwitcher({ views = [], activeId, onChange, className = '' }) {
  if (!views || views.length <= 1) return null

  return (
    <div
      role="tablist"
      aria-label="Dashboard view"
      className={clsx(
 'inline-flex shrink-0 flex-nowrap items-center gap-0.5 rounded-pill bg-canvas p-1',
        className
      )}
    >
      {views.map((view) => {
        const active = view.id === activeId
        return (
          <button
            key={view.id}
            type="button"
            role="tab"
            aria-selected={active}
            title={view.description}
            onClick={() => onChange(view.id)}
            className={clsx(
 'whitespace-nowrap rounded-pill px-3.5 py-1.5 text-xs font-semibold transition-colors duration-200',
              active
                ? 'bg-accent text-white'
                : 'text-ink-2 hover:bg-white hover:text-ink'
            )}
          >
            {view.label}
          </button>
        )
      })}
    </div>
  )
}
