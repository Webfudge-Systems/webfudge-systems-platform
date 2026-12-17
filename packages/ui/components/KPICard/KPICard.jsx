import React from 'react'
import { clsx } from 'clsx'
import { Card } from '../Card'

/**
 * KPICard Component
 *
 * A reusable card component for displaying key performance indicators with an icon,
 * title, value, and optional subtitle.
 *
 * @param {string} title - The title/label for the KPI
 * @param {number|string} value - The main value to display
 * @param {string} subtitle - Optional subtitle text (e.g., "5 deals", "No items")
 * @param {string} change - Optional change/trend indicator (e.g., "+12%", "-5%")
 * @param {string} changeType - Type of change: 'increase' or 'decrease'
 * @param {React.Component} icon - Icon component to display (from lucide-react or similar)
 * @param {string} colorScheme - Color scheme: 'orange', 'yellow', 'green', 'red', 'blue', 'purple', 'emerald', 'indigo'
 * @param {string} iconColorScheme - Optional override for the inner icon color
 * @param {string} iconBgColorScheme - Optional override for icon background color
 * @param {function} onClick - Optional click handler for the card
 * @param {string} className - Optional additional CSS classes
 * @param {boolean} compact - Same layout as default with less top/bottom padding and no subtitle/trend footer
 * @param {string} valueTitle - Optional native tooltip (e.g. full amount when value is compact)
 */
const KPICard = ({
  title,
  value,
  valueTitle,
  subtitle,
  change,
  changeType = 'increase',
  icon: Icon,
  colorScheme = 'blue',
  iconColorScheme = 'orange',
  iconBgColorScheme,
  onClick,
  className = '',
  compact = false,
}) => {
  // Minimal language: every scheme is a soft tint of one of five hues; only orange is saturated.
  const TINTS = {
    accent: { iconBg: 'bg-accent-soft', iconColor: 'text-accent', dotColor: 'bg-accent' },
    sage: { iconBg: 'bg-sage', iconColor: 'text-sage-ink', dotColor: 'bg-sage-ink' },
    sky: { iconBg: 'bg-sky-soft', iconColor: 'text-sky-ink', dotColor: 'bg-sky-ink' },
    sand: { iconBg: 'bg-sand-soft', iconColor: 'text-sand-ink', dotColor: 'bg-sand-ink' },
    rose: { iconBg: 'bg-rose-soft', iconColor: 'text-rose-ink', dotColor: 'bg-rose-ink' },
    neutral: { iconBg: 'bg-canvas-2', iconColor: 'text-ink-2', dotColor: 'bg-ink-3' },
  }
  const colorClasses = {
    orange: TINTS.accent,
    yellow: TINTS.sand,
    green: TINTS.sage,
    red: TINTS.rose,
    blue: TINTS.sky,
    purple: TINTS.neutral,
    emerald: TINTS.sage,
    indigo: TINTS.sky,
  }

  const colors = colorClasses[colorScheme] || TINTS.sky

  const paddingClass = compact ? 'px-5 py-4' : 'p-5 sm:p-6'
  const showFooter = !compact && (change || (!change && subtitle))

  const titleClass = 'mb-1.5 text-[13px] font-normal text-ink-2'
  const valueClass = clsx(
    'max-w-full truncate text-[28px] font-semibold leading-tight tabular-nums tracking-[-0.02em] text-ink sm:text-[30px]',
    showFooter && 'mb-2.5'
  )
  const footerClass = 'flex items-center gap-1.5 text-xs text-ink-3'
  const changePillClass = clsx(
    'rounded-pill px-2 py-0.5 text-xs font-medium',
    changeType === 'increase' ? 'bg-sage text-sage-ink' : 'bg-rose-soft text-rose-ink'
  )

  return (
    <Card
      variant="elevated"
      className={clsx(
        paddingClass,
        onClick && 'cursor-pointer transition-shadow hover:shadow-[0_4px_18px_rgba(21,20,15,0.07)]',
        className
      )}
      padding={false}
      onClick={onClick}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0 flex-1">
          <p className={titleClass}>{title}</p>
          <p className={valueClass} title={valueTitle || undefined}>
            {value}
          </p>
          {showFooter && change && (
            <div className={footerClass}>
              <span className={changePillClass}>{change}</span>
              {change !== '0' && <span>this period</span>}
            </div>
          )}
          {showFooter && !change && subtitle && (
            <div className={footerClass}>
              <span className={clsx('h-1.5 w-1.5 rounded-full', colors.dotColor)} aria-hidden />
              <span>{subtitle}</span>
            </div>
          )}
        </div>
        {Icon && (
          <div
            className={clsx(
              'flex h-9 w-9 shrink-0 items-center justify-center rounded-full',
              colors.iconBg
            )}
          >
            <Icon className={clsx('h-[18px] w-[18px]', colors.iconColor)} aria-hidden />
          </div>
        )}
      </div>
    </Card>
  )
}

export default KPICard
