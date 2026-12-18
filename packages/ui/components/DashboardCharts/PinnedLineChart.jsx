'use client'

import { useMemo } from 'react'
import { CHART } from './chartTokens'

/**
 * Fudge Minimal trend chart: hairline "barcode" texture under a thin orange smoothed line with an
 * orange pill pinned to the peak point. Pure SVG.
 *
 * @param {{ label: string, value: number }[]} data
 * @param {(v:number)=>string} [formatValue]
 */
export default function PinnedLineChart({
  data = [],
  formatValue = (v) => String(v),
  height = 230,
  className = '',
}) {
  const W = 560
  const H = height
  const bottom = 26
  const top = 40
  const padX = 24

  const { pts, peak, path } = useMemo(() => {
    const max = Math.max(1, ...data.map((d) => d.value))
    const step = data.length > 1 ? (W - padX * 2) / (data.length - 1) : 0
    const points = data.map((d, i) => [
      padX + i * step,
      H - bottom - (d.value / max) * (H - bottom - top),
    ])
    let peakIdx = 0
    points.forEach((p, i) => {
      if (p[1] < points[peakIdx][1]) peakIdx = i
    })
    let d = points.length ? `M${points[0].join(',')}` : ''
    for (let i = 1; i < points.length; i++) {
      const p = points[i - 1]
      const c = points[i]
      const mx = (p[0] + c[0]) / 2
      d += ` C${mx},${p[1]} ${mx},${c[1]} ${c[0]},${c[1]}`
    }
    return { pts: points, peak: peakIdx, path: d }
  }, [data, H])

  if (pts.length === 0) return null

  // Barcode texture: hairlines sampled along the polyline, height proportional to the curve.
  const texture = []
  const N = 56
  for (let i = 0; i < N; i++) {
    const x = padX + (i * (W - padX * 2)) / (N - 1)
    let y = pts[pts.length - 1][1]
    for (let k = 1; k < pts.length; k++) {
      if (x <= pts[k][0]) {
        const t = (x - pts[k - 1][0]) / (pts[k][0] - pts[k - 1][0] || 1)
        y = pts[k - 1][1] + (pts[k][1] - pts[k - 1][1]) * t
        break
      }
    }
    const h = (H - bottom - y) * (0.5 + 0.35 * Math.abs(Math.sin(i * 1.7)))
    texture.push({ x, h })
  }

  const [px, py] = pts[peak]
  const label = formatValue(data[peak].value)
  const pillW = Math.max(48, label.length * 7 + 18)
  const pillX = Math.min(Math.max(px - pillW / 2, 0), W - pillW)

  return (
    <svg viewBox={`0 0 ${W} ${H}`} width="100%" className={`block ${className}`} role="img">
      {texture.map((t, i) => (
        <line
          key={i}
          x1={t.x}
          x2={t.x}
          y1={H - bottom}
          y2={H - bottom - Math.max(t.h, 2)}
          stroke={CHART.barcode}
          strokeWidth="1"
        />
      ))}
      <path d={path} fill="none" stroke={CHART.accent} strokeWidth="1.6" strokeLinecap="round" />
      <circle cx={px} cy={py} r="4.5" fill="#fff" stroke={CHART.accent} strokeWidth="2" />
      <rect x={pillX} y={Math.max(py - 34, 0)} width={pillW} height="22" rx="11" fill={CHART.accent} />
      <text
        x={pillX + pillW / 2}
        y={Math.max(py - 34, 0) + 15}
        textAnchor="middle"
        fill="#fff"
        fontSize="12"
        fontWeight="500"
        fontFamily="inherit"
      >
        {label}
      </text>
      {data.map((d, i) => (
        <text
          key={d.label + i}
          x={pts[i][0]}
          y={H - 6}
          textAnchor="middle"
          fill={CHART.ink2}
          fontSize="12"
          fontFamily="inherit"
        >
          {d.label}
        </text>
      ))}
    </svg>
  )
}
