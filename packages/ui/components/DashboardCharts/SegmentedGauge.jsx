'use client'

import { CHART } from './chartTokens'
import { AnimatedValue } from '../AnimatedValue'

const SEGMENTS = 15
const W = 320
const H = 182
const CX = W / 2
const CY = 170
const R = 158

/** Half-circle gauge made of thick rounded segments, with one big number in the middle. */
export default function SegmentedGauge({ value = 0, label, className = '' }) {
  const pct = Math.max(0, Math.min(100, Math.round(Number(value) || 0)))
  const on = Math.round((pct / 100) * SEGMENTS)

  return (
    <div className={`relative mx-auto w-full max-w-sm ${className}`}>
      <svg viewBox={`0 0 ${W} ${H}`} width="100%" className="block" role="img" aria-label={`${label}: ${pct}%`}>
        {Array.from({ length: SEGMENTS }, (_, i) => (
          <rect
            key={i}
            x={CX - 9}
            y={CY - R}
            width="18"
            height="60"
            rx="6"
            transform={`rotate(${(180 * (i + 0.5)) / SEGMENTS - 90} ${CX} ${CY})`}
            fill={i < on ? CHART.accent : CHART.canvas}
            className="fudge-fade"
            style={{ animationDelay: `${i * 22}ms` }}
          />
        ))}
      </svg>
      <div className="pointer-events-none absolute inset-x-0 bottom-0 text-center">
        <p className="text-4xl font-semibold leading-none tracking-[-0.03em] tabular-nums text-ink">
          <AnimatedValue value={`${pct}%`} />
        </p>
        <p className="mt-1.5 text-xs text-ink-2">{label}</p>
      </div>
    </div>
  )
}
