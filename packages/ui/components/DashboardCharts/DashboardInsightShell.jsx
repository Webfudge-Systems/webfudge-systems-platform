'use client'

import { Card } from '../Card'

/**
 * Quiet header + body for dashboard insight cards (task overview, workload, projects).
 * One job per card: no inner grey panel, rows are separated by hairlines when `panelClassName` asks.
 */
export default function DashboardInsightShell({
  title,
  badge,
  subtitle,
  action,
  children,
  className = '',
  panelClassName = '',
}) {
  return (
    <Card padding={false} className={`p-5 ${className}`}>
      <div className="mb-3 flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-base font-semibold leading-tight text-ink">{title}</h2>
            {badge}
          </div>
          {subtitle ? (
            <p className="mt-0.5 line-clamp-1 text-xs leading-snug text-ink-3">{subtitle}</p>
          ) : null}
        </div>
        {action ? <div className="shrink-0">{action}</div> : null}
      </div>
      <div className={panelClassName}>{children}</div>
    </Card>
  )
}

export function InsightCountBadge({ children, tone = 'orange' }) {
  const tones = {
    orange: 'bg-accent-soft text-accent',
    blue: 'bg-canvas text-ink-2',
    violet: 'bg-canvas text-ink-2',
  }
  return (
    <span
      className={`rounded-pill px-2 py-0.5 text-[11px] font-semibold leading-none ${tones[tone] || tones.orange}`}
    >
      {children}
    </span>
  )
}
