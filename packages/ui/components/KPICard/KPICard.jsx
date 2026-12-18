import React from 'react'
import { clsx } from 'clsx'
import { ArrowUpRight } from 'lucide-react'
import { Card } from '../Card'

/**
 * KPICard (Fudge Minimal StatCard)
 *
 * Label + round arrow button on top, big tabular value, soft delta pill, and a bottom visual.
 * No icon tiles, no borders, 20px radius.
 *
 * @param {string} title - Label for the KPI
 * @param {number|string} value - The main value
 * @param {string} subtitle - Optional context shown as a neutral pill (e.g. "5 deals")
 * @param {string} change - Optional delta (e.g. "+12%", "-5%")
 * @param {string} changeType - 'increase' | 'decrease' (sage / rose pill)
 * @param {string} changeLabel - Text after the delta pill (default "vs last period")
 * @param {number[]} trend - Optional series; renders an orange sparkline with a soft fill
 * @param {number} progress - Optional 0..1; renders a 14-dot meter
 * @param {{value:number, tone?:'accent'|'accent-2'|'muted'|'hatch'}[]} segments - Optional segmented bar
 * @param {React.Component} icon - Accepted for backwards compatibility; the minimal card shows no icon tile
 * @param {string} colorScheme - Accepted for backwards compatibility; the minimal card is orange-only
 * @param {function} onClick - Optional click handler (card becomes a button-like card)
 * @param {boolean} compact - Smaller card without the bottom visual
 * @param {string} valueTitle - Optional native tooltip (e.g. full amount when value is compact)
 */
const SEGMENT_TONES = {
  accent: 'bg-accent',
  'accent-2': 'bg-[#F9A877]',
  muted: 'bg-canvas-2',
  hatch: 'bg-canvas bg-hatch',
}

function Sparkline({ points }) {
  const w = 240
  const h = 34
  const max = Math.max(...points)
  const min = Math.min(...points)
  const xy = points.map((v, i) => [
    (i * w) / Math.max(points.length - 1, 1),
    h - 3 - ((v - min) / (max - min || 1)) * (h - 8),
  ])
  const line = 'M' + xy.map((p) => p.join(',')).join(' L')
  return (
    <svg
      viewBox={`0 0 ${w} ${h}`}
      width="100%"
      height={h}
      preserveAspectRatio="none"
      className="mt-auto block"
      aria-hidden
    >
      <path d={`${line} L${w},${h} L0,${h}Z`} className="fill-accent-soft" />
      <path
        d={line}
        fill="none"
        className="stroke-accent"
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeLinejoin="round"
        vectorEffect="non-scaling-stroke"
      />
    </svg>
  )
}

function DotMeter({ progress }) {
  const total = 14
  const on = Math.round(Math.min(Math.max(progress, 0), 1) * total)
  return (
    <div className="mt-auto grid grid-cols-[repeat(14,1fr)] gap-[3px]" aria-hidden>
      {Array.from({ length: total }, (_, i) => (
        <i
          key={i}
          className={clsx('block h-[5px] rounded-full', i < on ? 'bg-accent' : 'bg-canvas-2')}
        />
      ))}
    </div>
  )
}

function SegmentBar({ segments }) {
  return (
    <div className="mt-auto flex gap-1.5" aria-hidden>
      {segments.map((s, i) => (
        <i
          key={i}
          className={clsx('block h-[34px] rounded-ctl', SEGMENT_TONES[s.tone || 'accent'])}
          style={{ flex: s.value }}
        />
      ))}
    </div>
  )
}

const KPICard = ({
  title,
  value,
  valueTitle,
  subtitle,
  change,
  changeType = 'increase',
  changeLabel = 'vs last period',
  trend,
  progress,
  segments,
  // eslint-disable-next-line no-unused-vars
  icon: _Icon,
  // eslint-disable-next-line no-unused-vars
  colorScheme,
  // eslint-disable-next-line no-unused-vars
  iconColorScheme,
  // eslint-disable-next-line no-unused-vars
  iconBgColorScheme,
  onClick,
  className = '',
  compact = false,
  hideEmptyVisual = false,
}) => {
  const hasTrend = Array.isArray(trend) && trend.length > 1
  const hasProgress = typeof progress === 'number'
  const hasSegments = Array.isArray(segments) && segments.length > 0

  const renderVisual = () => {
    if (compact) return null
    if (hasTrend) return <Sparkline points={trend} />
    if (hasProgress) return <DotMeter progress={progress} />
    if (hasSegments) return <SegmentBar segments={segments} />
    if (hideEmptyVisual) return null
    // No series supplied: neutral hatched baseline keeps card height and rhythm consistent.
    return <i className="mt-auto block h-[34px] rounded-ctl bg-canvas bg-hatch" aria-hidden />
  }

  const deltaPillClass = clsx(
    'inline-flex h-[22px] items-center whitespace-nowrap rounded-pill px-[9px] text-xs font-medium',
    changeType === 'increase' ? 'bg-sage text-sage-ink' : 'bg-rose-soft text-rose-ink'
  )

  return (
    <Card
      variant="elevated"
      className={clsx(
        'group flex flex-col gap-2.5 !rounded-card',
        compact || hideEmptyVisual ? 'min-h-0 px-5 py-4' : 'min-h-[150px] p-[22px]',
        onClick && 'cursor-pointer',
        className
      )}
      padding={false}
      onClick={onClick}
    >
      <div className="flex items-center justify-between gap-3 text-[13px] text-ink-2">
        <span className="min-w-0 truncate">{title}</span>
        <span
          className={clsx(
            'grid h-8 w-8 shrink-0 place-items-center rounded-full border border-line bg-white text-ink transition-colors',
            'group-hover:border-ink group-hover:bg-ink group-hover:text-white'
          )}
          aria-hidden
        >
          <ArrowUpRight className="h-3.5 w-3.5" strokeWidth={1.8} />
        </span>
      </div>

      <p
        className="max-w-full truncate text-[32px] font-semibold leading-tight tabular-nums tracking-[-0.03em] text-ink"
        title={valueTitle || undefined}
      >
        {value}
      </p>

      {!compact && (change || subtitle) ? (
        <div className="flex items-center gap-2 text-xs text-ink-3">
          {change ? (
            <>
              <span className={deltaPillClass}>{change}</span>
              {change !== '0' && <span>{changeLabel}</span>}
            </>
          ) : (
            <span className="inline-flex h-[22px] items-center whitespace-nowrap rounded-pill bg-canvas px-[9px] text-xs font-medium text-ink-2">
              {subtitle}
            </span>
          )}
        </div>
      ) : null}

      {renderVisual()}
    </Card>
  )
}

export default KPICard
