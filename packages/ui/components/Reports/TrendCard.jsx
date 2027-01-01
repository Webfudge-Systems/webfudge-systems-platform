'use client'

import { useId, useLayoutEffect, useRef, useState } from 'react'
import { CHART } from '../DashboardCharts/chartTokens'
import { AnimatedValue } from '../AnimatedValue'
import { Card } from '../Card'
import { SegmentedControl } from '../SegmentedControl'
import { changeOf } from './range'

const PAD = { top: 14, bottom: 30, left: 50, right: 14 }

/** The next round number at or above `v` whose half is round too, for the three marks on the left. */
function roundUp(v) {
  const size = 10 ** Math.floor(Math.log10(Math.max(v, 1)))
  return [1, 2, 4, 6, 8, 10].map((n) => n * size).find((n) => n >= v && n > 1)
}
/** A soft line that never swings above or below its points. */
const curve = (pts) => pts.reduce((d, [x, y], i) => (i ? `${d} C${(pts[i - 1][0] + x) / 2},${pts[i - 1][1]} ${(pts[i - 1][0] + x) / 2},${y} ${x},${y}` : `M${x},${y}`), '')

/**
 * A period as an orange line, with the period before as a grey dashed line behind it. Point at it, or use the
 * arrow keys, to read any step. Points come from `trendPoints`.
 */
export function TrendChart({ points, format = String, axisFormat = format, label, className = 'h-60' }) {
  const uid = useId().replace(/:/g, '')
  const box = useRef(null)
  const [{ w, height }, setSize] = useState({ w: 0, height: 0 })
  const [at, setAt] = useState(null)
  useLayoutEffect(() => {
    const measure = () => box.current && setSize({ w: box.current.clientWidth, height: box.current.clientHeight })
    measure()
    const watch = new ResizeObserver(measure)
    watch.observe(box.current)
    return () => watch.disconnect()
  }, [])

  const old = points.filter((p) => p.prev != null)
  const max = roundUp(Math.max(...points.map((p) => Math.max(p.value, p.prev || 0)), 1))
  const bottom = height - PAD.bottom
  const step = (w - PAD.left - PAD.right) / Math.max(points.length - 1, 1)
  const x = (i) => (points.length === 1 ? (PAD.left + w - PAD.right) / 2 : PAD.left + i * step)
  const y = (v) => bottom - (Math.max(v, 0) / max) * (bottom - PAD.top)
  const line = points.map((p, i) => [x(i), y(p.value)])
  const on = at == null ? null : Math.min(at, points.length - 1)
  const hover = on == null ? null : points[on]
  const every = Math.max(1, Math.ceil(points.length / Math.max(2, Math.floor(w / 84))))
  const shift = hover?.prev != null ? changeOf(hover.value, hover.prev).change : null
  const move = (e) => {
    const from = e.currentTarget.getBoundingClientRect().left
    setAt(Math.max(0, Math.min(points.length - 1, Math.round((e.clientX - from - PAD.left) / step))))
  }
  const keys = (e) => {
    const go = { ArrowLeft: -1, ArrowRight: 1 }[e.key]
    if (!go) return
    e.preventDefault()
    setAt((i) => Math.max(0, Math.min(points.length - 1, (i ?? (go > 0 ? -1 : points.length)) + go)))
  }

  return (
    <div ref={box} className={`relative ${className}`}>
      {w ? (
        <svg
          width={w} height={height} role="img" tabIndex={0}
          aria-label={`${label}. ${points.map((p) => `${p.long}: ${format(p.value)}`).join('. ')}`}
          className="absolute inset-0 block rounded-ctl outline-none focus-visible:ring-2 focus-visible:ring-accent/30"
          onPointerMove={move} onPointerDown={move} onPointerLeave={() => setAt(null)} onKeyDown={keys} onBlur={() => setAt(null)}
        >
          <defs>
            <linearGradient id={`fill-${uid}`} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0" stopColor={CHART.accent} stopOpacity="0.16" />
              <stop offset="1" stopColor={CHART.accent} stopOpacity="0" />
            </linearGradient>
          </defs>
          {[0, 0.5, 1].map((f) => <text key={f} x={0} y={y(max * f) + 4} fill={CHART.ink3} fontSize="11">{f ? axisFormat(max * f) : '0'}</text>)}
          {points.map((p, i) => (i % every ? null : <text key={p.from} x={x(i)} y={height - 6} textAnchor={points.length > 1 && i === 0 ? 'start' : i === points.length - 1 && i ? 'end' : 'middle'} fill={CHART.ink3} fontSize="11">{p.label}</text>))}
          <g key={`${points[0]?.from}-${points.length}`} className="fudge-draw">
            {line.length > 1 ? <path d={`${curve(line)} L${x(points.length - 1)},${bottom} L${x(0)},${bottom}Z`} fill={`url(#fill-${uid})`} /> : null}
            {old.length > 1 ? <path d={curve(old.map((p) => [x(points.indexOf(p)), y(p.prev)]))} fill="none" stroke={CHART.ink3} strokeOpacity="0.6" strokeWidth="1.5" strokeDasharray="4 4" /> : null}
            {line.length > 1 ? <path d={curve(line)} fill="none" stroke={CHART.accent} strokeWidth="2" strokeLinecap="round" /> : null}
          </g>
          {hover || line.length === 1 ? (
            <g>
              {hover ? <line x1={x(on)} x2={x(on)} y1={PAD.top} y2={bottom} stroke={CHART.hatch} /> : null}
              {hover?.prev != null ? <circle cx={x(on)} cy={y(hover.prev)} r="4" fill="#fff" stroke={CHART.ink3} strokeWidth="2" /> : null}
              <circle cx={x(on ?? 0)} cy={y(points[on ?? 0].value)} r="4.5" fill="#fff" stroke={CHART.accent} strokeWidth="2" />
            </g>
          ) : null}
        </svg>
      ) : null}
      {hover ? (
        <div
          role="status"
          className="fudge-fade pointer-events-none absolute top-0 z-10 w-48 rounded-ctl border border-line bg-white p-3 text-xs shadow-[0_12px_32px_-8px_rgba(26,26,23,0.18)]"
          style={{ left: x(on) + 204 > w ? Math.max(0, x(on) - 204) : x(on) + 12 }}
        >
          <p className="mb-2 flex items-center justify-between gap-2 font-semibold text-ink">{hover.long}{shift ? <span className="shrink-0 font-medium text-ink-2">{shift}</span> : null}</p>
          <Key tone="bg-accent" name="This period" value={format(hover.value)} />
          {hover.prev != null ? <Key tone="bg-ink-3/60" name="Before" value={format(hover.prev)} /> : null}
        </div>
      ) : null}
    </div>
  )
}

const Key = ({ tone, name, value }) => (
  <p className="mt-1 flex items-center gap-2 text-ink-2"><i className={`h-3 w-0.5 shrink-0 rounded-full ${tone}`} aria-hidden />{name}<span className="ml-auto font-semibold tabular-nums text-ink">{value}</span></p>
)

/** The pill after a big number: green when things got better, red when they got worse, grey when `neutral`. */
export function ChangePill({ change, changeType, neutral = false }) {
  if (!change) return null
  return <span className={`inline-flex h-[22px] items-center whitespace-nowrap rounded-pill px-[9px] text-xs font-medium ${neutral ? 'bg-canvas text-ink-2' : changeType === 'increase' ? 'bg-sage text-sage-ink' : 'bg-rose-soft text-rose-ink'}`}>{change}</span>
}

/**
 * The main card of a report: one number for the period, how it changed, and its line.
 * @param {{ value, label, points, total, before, format, axisFormat, neutral }[]} measures - more than one shows a switch;
 *   `neutral` is for numbers where more is neither good nor bad
 */
export function TrendCard({ title, measures, className = '' }) {
  const [pick, setPick] = useState(measures[0].value)
  const m = measures.find((x) => x.value === pick) || measures[0]
  const compared = m.before > 0 // an empty period before says nothing, so it is left out
  const points = compared ? m.points : m.points.map((p) => ({ ...p, prev: null }))
  return (
    <Card className={`flex flex-col ${className}`}>
      <div className="flex min-h-8 flex-wrap items-center justify-between gap-3">
        <h2 className="text-base font-semibold text-ink">{title}</h2>
        {measures.length > 1 ? <SegmentedControl aria-label="Show" options={measures.map(({ value, label }) => ({ value, label }))} value={m.value} onChange={setPick} /> : null}
      </div>
      <div className="mb-5 mt-3 flex flex-wrap items-center gap-x-3 gap-y-2">
        <p className="text-[32px] font-semibold leading-tight tracking-[-0.03em] tabular-nums text-ink"><AnimatedValue value={m.format(m.total)} /></p>
        {compared ? <ChangePill {...changeOf(m.total, m.before)} neutral={m.neutral} /> : null}
        {compared ? <span className="text-xs text-ink-2">{m.format(m.before)} in the period before</span> : null}
        {compared ? (
          <span className="ml-auto flex items-center gap-4 text-xs text-ink-2">
            <span className="flex items-center gap-1.5"><i className="h-0.5 w-3.5 rounded-full bg-accent" aria-hidden />This period</span>
            <span className="flex items-center gap-1.5"><i className="w-3.5 border-t-2 border-dashed border-ink-3/60" aria-hidden />Before</span>
          </span>
        ) : null}
      </div>
      <TrendChart key={m.value} className="min-h-60 flex-1" points={points} format={m.format} axisFormat={m.axisFormat} label={`${title}, ${m.label}`} />
    </Card>
  )
}
