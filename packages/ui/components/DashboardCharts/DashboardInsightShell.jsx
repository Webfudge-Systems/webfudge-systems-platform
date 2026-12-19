'use client'

import Link from 'next/link'
import { ArrowUpRight } from 'lucide-react'
import { Card } from '../Card'

/**
 * Card header + body for dashboard insight cards (task overview, workload, projects).
 * Same header pattern as the CRM dashboard cards: title, quiet subtitle, round ↗ "view all" button.
 */
export default function DashboardInsightShell({
  title,
  badge,
  subtitle,
  action,
  viewAllHref,
  viewAllLabel = 'View all',
  children,
  className = '',
  panelClassName = '',
}) {
  return (
    <Card padding={false} className={`p-6 ${className}`}>
      <div className="mb-4 flex items-start justify-between gap-4">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-xl font-semibold leading-tight text-ink">{title}</h2>
            {badge}
          </div>
          {subtitle ? <p className="mt-0.5 line-clamp-1 text-sm text-ink-2">{subtitle}</p> : null}
        </div>
        {viewAllHref ? (
          <Link
            href={viewAllHref}
            aria-label={`${viewAllLabel}: ${title}`}
            title={viewAllLabel}
            className="grid h-8 w-8 shrink-0 place-items-center rounded-full border border-line bg-white text-ink transition-colors hover:border-accent hover:text-accent"
          >
            <ArrowUpRight className="h-3.5 w-3.5" strokeWidth={1.8} aria-hidden />
          </Link>
        ) : action ? (
          <div className="shrink-0">{action}</div>
        ) : null}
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
