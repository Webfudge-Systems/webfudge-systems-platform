'use client'

import { useId } from 'react'
import { CHART } from '../DashboardCharts/chartTokens'

const W = 600
const H = 200
const BANDS = [[1, 0.14], [0.66, 0.3], [0.34, 0.75]]

/** Top edge of the flow: flat through each stage, easing into the next one. */
function edge(heights, scale) {
  const col = W / heights.length
  const hold = col * 0.28
  let d = ''
  heights.forEach((h, i) => {
    const mid = (i + 0.5) * col
    const y = H / 2 - (h * scale * H) / 2
    const [a, b] = [i ? mid - hold : 0, i < heights.length - 1 ? mid + hold : W]
    if (i) {
      const before = H / 2 - (heights[i - 1] * scale * H) / 2
      const from = mid - col + hold
      d += ` C${(from + a) / 2},${before} ${(from + a) / 2},${y} ${a},${y}`
    } else d = `M${a},${y}`
    d += ` L${b},${y}`
  })
  return d
}
/** The flow is symmetrical, so its bottom edge is the top edge mirrored. */
const shape = (heights, scale, id) => (
  <g key={scale} fill={`url(#${id})`}>
    <path d={`${edge(heights, scale)} L${W},${H / 2} L0,${H / 2}Z`} />
    <path d={`${edge(heights, scale)} L${W},${H / 2} L0,${H / 2}Z`} transform={`translate(0 ${H}) scale(1 -1)`} />
  </g>
)

/**
 * How much makes it from one stage to the next, as a narrowing flow.
 * @param {{ label: string, value: number, text?: string }[]} stages - first to last
 */
export function FlowFunnel({ stages, className = '' }) {
  const uid = useId().replace(/:/g, '')
  const max = Math.max(...stages.map((s) => s.value), 1)
  const heights = stages.map((s) => (s.value ? Math.max(s.value / max, 0.1) : 0.015))
  const cols = { gridTemplateColumns: `repeat(${stages.length}, minmax(0, 1fr))` }
  return (
    <div className={`flex flex-col ${className}`}>
      <div className="relative min-h-[180px] flex-1">
        <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" className="fudge-draw absolute inset-0 h-full w-full" aria-hidden>
          <defs>
            {BANDS.map(([scale, opacity]) => (
              <linearGradient key={scale} id={`${uid}${scale * 100}`} gradientUnits="userSpaceOnUse" x1="0" x2={W}>
                <stop offset="0" stopColor={CHART.accentMid} stopOpacity={opacity * 0.7} />
                <stop offset="1" stopColor={CHART.accent} stopOpacity={opacity} />
              </linearGradient>
            ))}
          </defs>
          {BANDS.map(([scale]) => shape(heights, scale, `${uid}${scale * 100}`))}
        </svg>
        <div className="absolute inset-0 grid items-center" style={cols}>
          {stages.map((s) => <span key={s.label} className="mx-auto max-w-full truncate rounded-pill bg-white px-2.5 py-1 text-xs font-semibold tabular-nums text-ink shadow-card">{s.text ?? s.value}</span>)}
        </div>
      </div>
      <ol className="mt-3 grid text-center" style={cols}>
        {stages.map((s, i) => {
          const was = i ? stages[i - 1].value : 0
          return (
            <li key={s.label} className={stages.length > 4 ? '' : 'px-1'}>
              <p className="text-xs font-semibold tabular-nums text-ink">{was && s.value <= was ? `${Math.round((s.value / was) * 100)}%` : ' '}</p>
              <p className={`mt-0.5 leading-tight text-ink-2 ${stages.length > 4 ? 'text-[11px] tracking-tight' : 'text-xs'}`}>{s.label}</p>
            </li>
          )
        })}
      </ol>
    </div>
  )
}
