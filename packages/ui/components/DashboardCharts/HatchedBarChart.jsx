'use client'

import { useId, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { CHART } from './chartTokens'

/**
 * Fudge Minimal bar chart: every bar is a hatched track with a soft sage fill, the active bar is
 * orange and carries a pinned dark tooltip pill. Pure SVG, no chart library.
 *
 * @param {{ name: string, value: number }[]} data
 * @param {(v:number)=>string} [formatValue] - label inside the tooltip and Y ticks
 * @param {number} [height]
 * @param {number} [defaultActiveIndex] - defaults to the tallest bar
 * @param {boolean} [fill] - take the whole size of a positioned parent (drawn 1:1, so text keeps its size)
 * Each datum may carry `tip` (string) to override the tooltip text.
 */
export default function HatchedBarChart({
  data = [],
  formatValue = (v) => String(v),
  height = 230,
  defaultActiveIndex,
  fill = false,
  className = '',
}) {
  const uid = useId().replace(/:/g, '')
  const peak = useMemo(
    () => data.reduce((best, d, i) => (d.value > (data[best]?.value ?? -1) ? i : best), 0),
    [data]
  )
  const [hover, setHover] = useState(null)
  const active = hover ?? defaultActiveIndex ?? peak

  const svgRef = useRef(null)
  const [size, setSize] = useState(null)
  useLayoutEffect(() => {
    const el = svgRef.current
    if (!fill || !el) return undefined
    const measure = () => {
      const { clientWidth: w, clientHeight: h } = el.parentElement
      if (w && h) setSize({ w, h })
    }
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(el.parentElement)
    return () => observer.disconnect()
  }, [fill])

  const W = size?.w ?? 560
  const H = size?.h ?? height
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
    <svg
      ref={svgRef}
      viewBox={`0 0 ${W} ${H}`}
      width="100%"
      className={`block ${fill ? 'absolute inset-0 h-full' : ''} ${className}`}
      role="img"
    >
      <defs>
        <pattern
          id={`hatch-${uid}`}
          width="5"
          height="5"
          patternUnits="userSpaceOnUse"
          patternTransform="rotate(45)"
        >
          <line x1="0" y1="0" x2="0" y2="5" stroke={CHART.hatch} strokeWidth="1" />
        </pattern>
      </defs>
      {[0, 0.5, 1].map((f) => (
        <text
          key={f}
          x={0}
          y={top + plotH * (1 - f) + 4}
          fill={CHART.ink3}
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
        const tipText = d.tip || formatValue(d.value)
        const tipW = Math.max(44, tipText.length * 6.6 + 18)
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
                className="fudge-grow-y transition-[fill] duration-200"
                style={{ animationDelay: `${i * 35}ms` }}
                fill={on ? CHART.accent : CHART.sage}
              />
            ) : null}
            <rect x={left + i * slot} y={0} width={slot} height={H} fill="transparent" />
            <text
              x={cx}
              y={H - 8}
              textAnchor="middle"
              fill={on ? CHART.ink : CHART.ink2}
              fontSize="12"
              fontWeight={on ? 600 : 400}
              fontFamily="inherit"
            >
              {d.name}
            </text>
            {on ? (
              <g className="fudge-fade">
                <rect
                  x={Math.min(Math.max(cx - tipW / 2, 0), W - tipW)}
                  y={Math.max(top + plotH - bh - 30, 0)}
                  width={tipW}
                  height="22"
                  rx="11"
                  fill={CHART.ink}
                />
                <path
                  d={`M${cx - 5},${Math.max(top + plotH - bh - 30, 0) + 21} L${cx},${
                    Math.max(top + plotH - bh - 30, 0) + 27
                  } L${cx + 5},${Math.max(top + plotH - bh - 30, 0) + 21}Z`}
                  fill={CHART.ink}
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
                  {tipText}
                </text>
              </g>
            ) : null}
          </g>
        )
      })}
    </svg>
  )
}
