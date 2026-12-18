'use client'

import { CHART } from './chartTokens'
import { useMemo, useState } from 'react'
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  Cell,
  Rectangle,
} from 'recharts'
import { STACK_SERIES, STACK_ORDER } from './stackedBarChartTheme'

function shortenBarLabel(name) {
  const s = String(name || '').trim()
  if (!s) return '—'
  if (s.includes('@')) {
    const local = s.split('@')[0]
    return local.length > 14 ? `${local.slice(0, 12)}…` : local
  }
  return s.length > 16 ? `${s.slice(0, 14)}…` : s
}

function StackedTooltip({ active, payload, label }) {
  if (!active || !payload?.length) return null
  const rows = payload.filter((p) => Number(p.value) > 0)
  const total = rows.reduce((sum, p) => sum + (Number(p.value) || 0), 0)

  return (
    <div className="min-w-[11rem] rounded-xl bg-ink px-3.5 py-3 text-white shadow-[0_8px_24px_rgba(21,20,15,0.25)]">
      <p className="mb-2 text-sm font-semibold text-white">{label}</p>
      <ul className="space-y-2">
        {rows.map((entry) => {
          const key = entry.dataKey
          const theme = STACK_SERIES[key] || STACK_SERIES.pending
          const value = Number(entry.value) || 0
          const pct = total > 0 ? Math.round((value / total) * 1000) / 10 : 0
          return (
            <li key={key} className="flex items-center justify-between gap-4 text-xs">
              <span className="flex items-center gap-2 text-white/70">
                <span
                  className="h-2.5 w-2.5 rounded-full"
                  style={{ backgroundColor: theme.color }}
                />
                {theme.label}
              </span>
              <span className="font-semibold tabular-nums text-white">
                {value}
                <span className="ml-1 font-normal text-white/50">({pct}%)</span>
              </span>
            </li>
          )
        })}
      </ul>
      <p className="mt-2.5 border-t border-white/10 pt-2 text-xs text-white/60">
        Total: <span className="font-semibold text-white">{total}</span> task{total === 1 ? '' : 's'}
      </p>
    </div>
  )
}

function SummaryChips({ totals, grandTotal }) {
  return (
    <div className="relative mb-4 flex flex-wrap items-center gap-2">
      <span className="inline-flex items-center gap-1.5 rounded-full bg-canvas-2 px-3 py-1 text-xs font-medium text-ink">
        <span className="tabular-nums">{grandTotal}</span> total task{grandTotal === 1 ? '' : 's'}
      </span>
      {STACK_ORDER.map((key) => {
        const theme = STACK_SERIES[key]
        const value = totals[key] ?? 0
        if (value === 0) return null
        const pct = grandTotal > 0 ? Math.round((value / grandTotal) * 1000) / 10 : 0
        return (
          <div
            key={key}
            className={`inline-flex items-center gap-2 rounded-full px-3 py-1 text-xs font-medium ${theme.pill}`}
          >
            <span
              className="h-2 w-2 rounded-full"
              style={{ backgroundColor: theme.color }}
            />
            {theme.label}
            <span className="tabular-nums">{value}</span>
            <span className="text-[10px] font-medium opacity-70">({pct}%)</span>
          </div>
        )
      })}
    </div>
  )
}

function InlineLegend({ totals, grandTotal }) {
  if (grandTotal === 0) return null
  return (
    <div className="relative mt-4 flex flex-wrap items-center justify-center gap-x-5 gap-y-2 pt-2">
      {STACK_ORDER.map((key) => {
        const theme = STACK_SERIES[key]
        const value = totals[key] ?? 0
        const pct = grandTotal > 0 ? Math.round((value / grandTotal) * 1000) / 10 : 0
        return (
          <div key={key} className="flex items-center gap-2 text-xs text-ink-2">
            <span
              className="h-2.5 w-2.5 rounded-full"
              style={{ backgroundColor: theme.color }}
            />
            <span>{theme.label}</span>
            <span className="font-semibold tabular-nums text-ink">{value}</span>
            <span className="text-[10px] text-ink-3">({pct}%)</span>
          </div>
        )
      })}
    </div>
  )
}

const ACTIVE_OPACITY = 0.5
const BAR_RADIUS = 10

function topRadiusForSegment(row, dataKey) {
  const overdue = row?.overdue ?? 0
  const pending = row?.pending ?? 0
  const completed = row?.completed ?? 0
  if (dataKey === 'completed' && completed > 0) return [BAR_RADIUS, BAR_RADIUS, 0, 0]
  if (dataKey === 'pending' && pending > 0 && completed === 0) return [BAR_RADIUS, BAR_RADIUS, 0, 0]
  if (dataKey === 'overdue' && overdue > 0 && pending === 0 && completed === 0) {
    return [BAR_RADIUS, BAR_RADIUS, 0, 0]
  }
  return [0, 0, 0, 0]
}

function makeStackBarShape(dataKey) {
  return function StackBarShape(props) {
    const { fill: baseFill, x, y, width, height, payload, fillOpacity } = props
    if (!height || height <= 0) return null
    const fill = dataKey === 'pending' ? 'url(#fudgeHatchPending)' : baseFill
    return (
      <Rectangle
        x={x}
        y={y}
        width={width}
        height={height}
        fill={fill}
        radius={topRadiusForSegment(payload, dataKey)}
        fillOpacity={fillOpacity}
        stroke="#ffffff"
        strokeWidth={1.5}
      />
    )
  }
}

/**
 * Stacked vertical bar chart with polished dashboard styling.
 * Each data item should have: { name, overdue, pending, completed }
 */
export default function GradientStackedBarChart({
  data = [],
  height = 300,
  showSummary = true,
  emptyMessage = 'No data to display.',
  className = '',
}) {
  const [activeIndex, setActiveIndex] = useState(-1)

  const { totals, grandTotal, chartData, yMax } = useMemo(() => {
    const out = { overdue: 0, pending: 0, completed: 0 }
    let max = 0
    let sum = 0

    const rows = data.map((row) => {
      const overdue = row.overdue ?? 0
      const pending = row.pending ?? 0
      const completed = row.completed ?? 0
      const total = overdue + pending + completed
      out.overdue += overdue
      out.pending += pending
      out.completed += completed
      sum += total
      if (total > max) max = total
      return {
        ...row,
        overdue,
        pending,
        completed,
        _total: total,
        _label: shortenBarLabel(row.name),
        _fullName: row.name,
      }
    })

    const padded = Math.ceil(max * 1.12) || 4
    return {
      totals: out,
      grandTotal: sum,
      chartData: rows,
      yMax: padded < 4 ? 4 : padded,
    }
  }, [data])

  if (!data.length) {
    return (
      <div
        className={`flex items-center justify-center rounded-card bg-canvas ${className}`}
        style={{ minHeight: height }}
      >
        <p className="px-4 text-center text-sm text-ink-3">{emptyMessage}</p>
      </div>
    )
  }

  return (
    <div
      className={`relative overflow-hidden px-1 py-2 ${className}`}
    >

      {showSummary ? <SummaryChips totals={totals} grandTotal={grandTotal} /> : null}

      <div className="relative w-full" style={{ height }}>
        <ResponsiveContainer width="100%" height="100%">
          <BarChart
            data={chartData}
            margin={{ top: 12, right: 12, left: 4, bottom: 4 }}
            barCategoryGap="22%"
            barGap={2}
            onMouseLeave={() => setActiveIndex(-1)}
          >
            <defs>
              <pattern
                id="fudgeHatchPending"
                width="5"
                height="5"
                patternUnits="userSpaceOnUse"
                patternTransform="rotate(45)"
              >
                <rect width="5" height="5" fill={CHART.canvas} />
                <line x1="0" y1="0" x2="0" y2="5" stroke={CHART.hatch} strokeWidth="1.5" />
              </pattern>
            </defs>
            <XAxis
              dataKey="_label"
              tick={{ fontSize: 11, fill: CHART.ink3, fontWeight: 500 }}
              axisLine={false}
              tickLine={false}
              dy={10}
              interval={0}
            />
            <YAxis
              allowDecimals={false}
              domain={[0, yMax]}
              tick={{ fontSize: 11, fill: CHART.ink3, fontWeight: 400 }}
              axisLine={false}
              tickLine={false}
              width={28}
              tickCount={5}
            />
            <Tooltip
              content={<StackedTooltip />}
              cursor={{ fill: 'rgba(21, 20, 15, 0.03)', radius: 10 }}
              labelFormatter={(label, payload) =>
                payload?.[0]?.payload?._fullName ?? label
              }
            />
            <Bar
              dataKey="overdue"
              stackId="stack"
              fill={STACK_SERIES.overdue.color}
              maxBarSize={52}
              shape={makeStackBarShape('overdue')}
              
              onMouseEnter={(_, index) => setActiveIndex(index)}
            >
              {chartData.map((_, index) => (
                <Cell
                  key={`overdue-${index}`}
                  fill={STACK_SERIES.overdue.color}
                  fillOpacity={activeIndex === -1 || activeIndex === index ? 1 : ACTIVE_OPACITY}
                />
              ))}
            </Bar>
            <Bar
              dataKey="pending"
              stackId="stack"
              fill={STACK_SERIES.pending.color}
              maxBarSize={52}
              shape={makeStackBarShape('pending')}
              onMouseEnter={(_, index) => setActiveIndex(index)}
            >
              {chartData.map((_, index) => (
                <Cell
                  key={`pending-${index}`}
                  fill={STACK_SERIES.pending.color}
                  fillOpacity={activeIndex === -1 || activeIndex === index ? 1 : ACTIVE_OPACITY}
                />
              ))}
            </Bar>
            <Bar
              dataKey="completed"
              stackId="stack"
              fill={STACK_SERIES.completed.color}
              maxBarSize={52}
              shape={makeStackBarShape('completed')}
              onMouseEnter={(_, index) => setActiveIndex(index)}
            >
              {chartData.map((_, index) => (
                <Cell
                  key={`completed-${index}`}
                  fill={STACK_SERIES.completed.color}
                  fillOpacity={activeIndex === -1 || activeIndex === index ? 1 : ACTIVE_OPACITY}
                />
              ))}
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      </div>

      <InlineLegend totals={totals} grandTotal={grandTotal} />
    </div>
  )
}
