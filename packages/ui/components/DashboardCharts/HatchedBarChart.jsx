'use client'

import { useId, useMemo, useState } from 'react'

/**
 * Fudge Minimal bar chart: every bar is a hatched track with a soft sage fill, the active bar is
 * orange and carries a pinned dark tooltip pill. Pure SVG, no chart library.
 *
 * @param {{ name: string, value: number }[]} data
 * @param {(v:number)=>string} [formatValue] - label inside the tooltip and Y ticks
 * @param {number} [height]
 * @param {number} [defaultActiveIndex] - defaults to the tallest bar
 */
export default function HatchedBarChart({
  data = [],
  formatValue = (v) => String(v),
  height = 230,
  defaultActiveIndex,
  className = '',
}) {
  const uid = useId().replace(/:/g, '')
  const peak = useMemo(
    () => data.reduce((best, d, i) => (d.value > (data[best]?.value ?? -1) ? i : best), 0),
    [data]
  )
  const [hover, setHover] = useState(null)
  const active = hover ?? defaultActiveIndex ?? peak

  const W = 560
  const H = height
  const left = 40
  const bottom = 28
  const top = 34
  const max = Math.max(1, ...data.map((d) => d.value))
  const niceMax = (() => {
    const mag = Math.pow(10, Math.floor(Math.log10(max)))
    return Math.ceil(max / mag) * mag
  })()
  const plotH = H - top - bottom
  const slot = (W - left) / Math.max(data.length, 1)
  const barW = Math.min(34, slot * 0.6)

  return (
    <svg viewBox={`0 0 ${W} ${H}`} width="100%" className={`block ${className}`} role="img">
      <defs>
        <pattern
          id={`hatch-${uid}`}
          width="5"
          height="5"
          patternUnits="userSpaceOnUse"
          patternTransform="rotate(45)"
        >
          <line x1="0" y1="0" x2="0" y2="5" stroke="#CFCDC2" strokeWidth="1" />
        </pattern>
      </defs>
      {[0, 0.5, 1].map((f) => (
        <text
          key={f}
          x={0}
          y={top + plotH * (1 - f) + 4}
          fill="#A19F94"
          fontSize="11"
          fontFamily="inherit"
        >
          {f === 0 ? '0' : formatValue(niceMax * f)}
        </text>
      ))}
      {data.map((d, i) => {
        const x = left + i * slot + (slot - barW) / 2
        const bh = (plotH * d.value) / niceMax
        const on = i === active
        const cx = x + barW / 2
        const tipW = Math.max(44, formatValue(d.value).length * 7 + 18)
        return (
          <g key={d.name + i} onMouseEnter={() => setHover(i)} onMouseLeave={() => setHover(null)}>
            <rect x={x} y={top} width={barW} height={plotH} rx="11" fill={`url(#hatch-${uid})`} />
            {bh > 0 ? (
              <rect
                x={x}
                y={top + plotH - bh}
                width={barW}
                height={Math.max(bh, 8)}
                rx="11"
                fill={on ? '#F5630F' : '#E1EFD6'}
              />
            ) : null}
            <rect x={left + i * slot} y={0} width={slot} height={H} fill="transparent" />
            <text
              x={cx}
              y={H - 8}
              textAnchor="middle"
              fill={on ? '#15140F' : '#6B6A62'}
              fontSize="12"
              fontWeight={on ? 600 : 400}
              fontFamily="inherit"
            >
              {d.name}
            </text>
            {on ? (
              <g>
                <rect
                  x={Math.min(Math.max(cx - tipW / 2, 0), W - tipW)}
                  y={Math.max(top + plotH - bh - 30, 0)}
                  width={tipW}
                  height="22"
                  rx="11"
                  fill="#15140F"
                />
                <path
                  d={`M${cx - 5},${Math.max(top + plotH - bh - 30, 0) + 21} L${cx},${
                    Math.max(top + plotH - bh - 30, 0) + 27
                  } L${cx + 5},${Math.max(top + plotH - bh - 30, 0) + 21}Z`}
                  fill="#15140F"
                />
                <text
                  x={Math.min(Math.max(cx - tipW / 2, 0), W - tipW) + tipW / 2}
                  y={Math.max(top + plotH - bh - 30, 0) + 15}
                  textAnchor="middle"
                  fill="#fff"
                  fontSize="12"
                  fontWeight="500"
                  fontFamily="inherit"
                >
                  {formatValue(d.value)}
                </text>
              </g>
            ) : null}
          </g>
        )
      })}
    </svg>
  )
}
