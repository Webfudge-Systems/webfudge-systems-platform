'use client'

import { CHART } from './chartTokens'
import { AnimatedValue } from '../AnimatedValue'

const R = 46
const C = 2 * Math.PI * R
const DOTS = 20

/** Dark card with one percentage: orange arc for the value, white dots for what is left. */
export default function RingStat({ value = 0, label, caption, className = '' }) {
  const pct = Math.max(0, Math.min(100, Number(value) || 0))
  const text = `${pct.toFixed(1)}%`

  return (
    <div className={`flex min-h-[150px] items-center gap-5 rounded-card bg-ink p-[22px] text-white ${className}`}>
      <svg viewBox="0 0 112 112" className="h-28 w-28 shrink-0" role="img" aria-label={`${label}: ${text}`}>
        <g transform="rotate(-90 56 56)">
          {Array.from({ length: DOTS }, (_, i) => {
            if (i / DOTS <= pct / 100 && pct > 0) return null
            const a = (2 * Math.PI * i) / DOTS
            return <circle key={i} cx={56 + R * Math.cos(a)} cy={56 + R * Math.sin(a)} r="2.5" fill="#fff" />
          })}
          {pct > 0 ? (
            <circle
              cx="56"
              cy="56"
              r={R}
              fill="none"
              stroke={CHART.accent}
              strokeWidth="8"
              strokeLinecap="round"
              strokeDasharray={`${(pct / 100) * C} ${C}`}
              className="fudge-fade"
            />
          ) : null}
        </g>
      </svg>
      <div className="min-w-0">
        <p className="text-[13px] text-white/70">{label}</p>
        <p className="text-[32px] font-semibold leading-tight tracking-[-0.03em] tabular-nums">
          <AnimatedValue value={text} />
        </p>
        {caption ? <p className="text-xs text-white/60">{caption}</p> : null}
      </div>
    </div>
  )
}
