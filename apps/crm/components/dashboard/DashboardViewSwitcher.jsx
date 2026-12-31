'use client'

import { SegmentedControl } from '@webfudge/ui'

/** Personal / Sales / Manager dashboard views. */
export default function DashboardViewSwitcher({ views = [], activeId, onChange, className = '' }) {
  if (!views || views.length <= 1) return null

  return (
    <SegmentedControl
      aria-label="Dashboard view"
      className={className}
      value={activeId}
      onChange={onChange}
      options={views.map((view) => ({ value: view.id, label: view.label }))}
    />
  )
}
