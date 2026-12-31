'use client'

import { SegmentedControl } from '../SegmentedControl'

/**
 * The main switch in a home page header (Personal / Sales / Manager / AI, or Dashboard / AI).
 * Orange and a size up from a small filter, because it changes the whole dashboard. Same in every app.
 *
 * @param {{ id: string, label: React.ReactNode }[]} views
 */
export function HomeViewSwitcher({ views = [], activeId, onChange, className, 'aria-label': ariaLabel = 'Dashboard view' }) {
  if (views.length <= 1) return null
  return (
    <SegmentedControl
      aria-label={ariaLabel}
      size="md"
      pillClassName="bg-accent"
      className={className}
      value={activeId}
      onChange={onChange}
      options={views.map((view) => ({ value: view.id, label: view.label }))}
    />
  )
}

export default HomeViewSwitcher
