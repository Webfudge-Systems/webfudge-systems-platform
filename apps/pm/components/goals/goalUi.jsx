'use client'

import { ProgressBar } from '@webfudge/ui'
import { HEALTH, HealthBadge, plural, userName, userOptions } from '../shared'

/** Small shared pieces for Goals / OKRs (W12). */

export { HEALTH, HealthBadge, plural, userName, userOptions }

export function GoalProgress({ value, health, size = 'sm', className, label = 'Progress' }) {
  return <ProgressBar value={value} label={false} size={size} tone={(HEALTH[health] || HEALTH.on_track).tone} className={className} aria-label={label} />
}

const fmt = (n) => (Number.isInteger(Number(n)) ? Number(n).toLocaleString() : Number(n).toFixed(1))

/** "12 of 20 signups", "45% of 80%", "3 of 5 tasks done" */
export function krValueText(kr) {
  if (kr.metricType === 'tasks') return kr.targetValue ? `${fmt(kr.currentValue)} of ${fmt(kr.targetValue)} tasks done` : 'No tasks linked yet'
  if (kr.metricType === 'percent') return `${fmt(kr.currentValue)}% of ${fmt(kr.targetValue)}%`
  return `${fmt(kr.currentValue)} of ${fmt(kr.targetValue)}${kr.unit ? ` ${kr.unit}` : ''}`
}

export function relativeTime(iso) {
  if (!iso) return ''
  const m = Math.round((Date.now() - new Date(iso).getTime()) / 60000)
  if (m < 1) return 'just now'
  if (m < 60) return `${m}m ago`
  const h = Math.round(m / 60)
  if (h < 24) return `${h}h ago`
  const d = Math.round(h / 24)
  return d < 30 ? `${d}d ago` : new Date(iso).toLocaleDateString()
}

/** Current quarter label, e.g. "Q4 2026". */
export function currentQuarter() {
  const d = new Date()
  return `Q${Math.floor(d.getMonth() / 3) + 1} ${d.getFullYear()}`
}
