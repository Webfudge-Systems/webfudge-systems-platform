'use client'

import { Badge, ProgressBar } from '@webfudge/ui'

/** Small shared pieces for Goals / OKRs (W12). */

export const HEALTH = {
  on_track: { label: 'On track', variant: 'success', tone: 'success' },
  at_risk: { label: 'At risk', variant: 'warning', tone: 'warning' },
  off_track: { label: 'Off track', variant: 'danger', tone: 'danger' },
}

export const userName = (u) => (u ? u.name || [u.firstName, u.lastName].filter(Boolean).join(' ') || u.username || u.email : '')
export const userOptions = (users) => users.map((u) => ({ value: u.id, label: userName(u) }))
export const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`

export function HealthBadge({ value }) {
  const h = HEALTH[value] || HEALTH.on_track
  return (
    <Badge size="sm" variant={h.variant} className="shrink-0 whitespace-nowrap">
      {h.label}
    </Badge>
  )
}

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
