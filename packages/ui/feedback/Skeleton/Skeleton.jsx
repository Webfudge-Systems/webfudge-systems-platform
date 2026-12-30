'use client'

import { clsx } from 'clsx'
import { useRevealAfter } from '../../hooks/useMotion'

/**
 * Loading placeholders for every Fudge OS app. Pick the one shaped like what is coming:
 *   TableSkeleton   a list page          DetailSkeleton  a record page
 *   FormSkeleton    a form or settings   ListSkeleton    a widget, panel or conversation list
 *   ChartSkeleton   a chart              BoardSkeleton   a kanban board
 *   PageSkeleton    a whole page         ShellSkeleton   the app before sign-in is known
 * Use `Spinner` only inside buttons and next to a short line of text.
 */

/** `card` puts the placeholder on its own white card, for when it is not already inside one. */
const CARD = 'overflow-hidden rounded-card bg-white shadow-card'

/** One grey bar. Size it with classes. */
export function Skeleton({ className = 'h-4 w-full' }) {
  return <span aria-hidden="true" className={clsx('fudge-skeleton block', /\brounded/.test(className) ? '' : 'rounded-full', className)} />
}

/** Announces loading once, waits a moment before showing, and hands over to the content's entrance. */
export function SkeletonRegion({ label = 'Loading', className, children }) {
  const ref = useRevealAfter()
  return (
    <div ref={ref} role="status" aria-busy="true" className={clsx('fudge-loading w-full', className)}>
      {children}
      {/* Last, so `space-y-*` does not push the first visible block down. */}
      <span className="sr-only">{label}</span>
    </div>
  )
}

const WIDTHS = ['w-3/4', 'w-1/2', 'w-2/3', 'w-5/6', 'w-3/5']
const width = (r, c) => WIDTHS[(r * 2 + c * 3) % WIDTHS.length]
/** Lower rows are fainter, so the list reads as still arriving. */
const fade = (i, total) => ({ opacity: Math.max(0.25, 1 - (i / Math.max(total, 1)) * 0.85) })

export function TableSkeleton({ rows = 8, columns = 5, label = 'Loading', card = false, className }) {
  const cols = Math.min(Math.max(columns, 2), 7)
  const grid = { gridTemplateColumns: `minmax(0,2fr) repeat(${cols - 1}, minmax(0,1fr))` }
  return (
    <SkeletonRegion label={label} className={clsx(card && CARD, className)}>
      <div className="grid items-center gap-6 border-b border-line px-6 py-4" style={grid}>
        {Array.from({ length: cols }, (_, c) => (
          <Skeleton key={c} className="h-2.5 w-16 max-w-full" />
        ))}
      </div>
      <div className="divide-y divide-line">
        {Array.from({ length: rows }, (_, r) => (
          <div key={r} className="grid h-[60px] items-center gap-6 px-6" style={{ ...grid, ...fade(r, rows) }}>
            <div className="flex min-w-0 items-center gap-3">
              <Skeleton className="h-8 w-8 shrink-0" />
              <Skeleton className={clsx('h-3', width(r, 0))} />
            </div>
            {Array.from({ length: cols - 1 }, (_, c) => (
              <Skeleton key={c} className={clsx(c === 1 ? 'h-5' : 'h-3', width(r, c + 1))} />
            ))}
          </div>
        ))}
      </div>
    </SkeletonRegion>
  )
}

export function ListSkeleton({ rows = 4, avatar = true, label = 'Loading', card = false, className }) {
  return (
    <SkeletonRegion label={label} className={clsx('space-y-4', card ? clsx(CARD, 'p-6') : 'py-2', className)}>
      {Array.from({ length: rows }, (_, r) => (
        <div key={r} className="flex items-center gap-3" style={fade(r, rows)}>
          {avatar ? <Skeleton className="h-9 w-9 shrink-0" /> : null}
          <div className="min-w-0 flex-1 space-y-2">
            <Skeleton className={clsx('h-3', width(r, 1))} />
            <Skeleton className={clsx('h-2.5', width(r + 1, 2))} />
          </div>
        </div>
      ))}
    </SkeletonRegion>
  )
}

export function FormSkeleton({ fields = 6, label = 'Loading', card = false, className }) {
  return (
    <SkeletonRegion label={label} className={clsx('grid grid-cols-1 gap-x-6 gap-y-5 sm:grid-cols-2', card && clsx(CARD, 'p-6'), className)}>
      {Array.from({ length: fields }, (_, i) => (
        <div key={i} className="space-y-2" style={fade(i, fields)}>
          <Skeleton className="h-2.5 w-24" />
          <Skeleton className="h-10 w-full rounded-ctl" />
        </div>
      ))}
    </SkeletonRegion>
  )
}

const BARS = ['h-2/5', 'h-3/5', 'h-1/2', 'h-4/5', 'h-3/5', 'h-full', 'h-2/3', 'h-1/2']

export function ChartSkeleton({ label = 'Loading', className = 'h-56' }) {
  return (
    <SkeletonRegion label={label} className={clsx('flex items-end gap-3', className)}>
      {BARS.map((h, i) => (
        <Skeleton key={i} className={clsx('min-w-0 flex-1 rounded-ctl', h)} />
      ))}
    </SkeletonRegion>
  )
}

export function BoardSkeleton({ columns = 4, label = 'Loading', className }) {
  return (
    <SkeletonRegion label={label} className={clsx('grid grid-cols-2 gap-4 p-4 lg:grid-cols-4', className)}>
      {Array.from({ length: columns }, (_, c) => (
        <div key={c} className="space-y-3 rounded-card bg-canvas p-3">
          <Skeleton className="h-3 w-24" />
          {Array.from({ length: 3 - (c % 2) }, (_, r) => (
            <div key={r} className="space-y-3 rounded-ctl bg-white p-4" style={fade(r, 3)}>
              <Skeleton className={clsx('h-3', width(r, c))} />
              <Skeleton className={clsx('h-2.5', width(c, r))} />
            </div>
          ))}
        </div>
      ))}
    </SkeletonRegion>
  )
}

function KpiBody() {
  return (
    <>
      <Skeleton className="h-3 w-24" />
      <Skeleton className="mt-5 h-7 w-20 rounded-ctl" />
      <Skeleton className="mt-4 h-4 w-16" />
    </>
  )
}

/** KPI card placeholder, the size of KPICard. */
export function KPICardSkeleton() {
  return (
    <div className="rounded-card bg-white px-5 py-4 shadow-card" aria-hidden="true">
      <KpiBody />
    </div>
  )
}

export function KPICardsRowSkeleton({ count = 4, label = 'Loading' }) {
  return (
    <SkeletonRegion label={label} className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
      {Array.from({ length: count }, (_, i) => (
        <KPICardSkeleton key={i} />
      ))}
    </SkeletonRegion>
  )
}

export function CardSkeleton({ lines = 3, className }) {
  return (
    <div className={clsx('rounded-card bg-white p-6 shadow-card', className)} aria-hidden="true">
      <Skeleton className="h-4 w-36" />
      <div className="mt-6 space-y-4">
        {Array.from({ length: lines }, (_, i) => (
          <Skeleton key={i} className={clsx('h-3', width(i, 1))} />
        ))}
      </div>
    </div>
  )
}

/** Card with a title and a plain body, for dashboard panels. Pass `children` to outline the real body instead. */
export function WidgetCardSkeleton({ className = '', minHeight = 'min-h-[280px]', children }) {
  return (
    <div className={clsx('flex flex-col rounded-card bg-white p-6 shadow-card', className)} aria-hidden="true">
      <Skeleton className="h-4 w-36" />
      <Skeleton className="mt-2.5 h-2.5 w-52 max-w-full" />
      {children ? (
        <div className="mt-6 flex min-h-0 flex-1 flex-col">{children}</div>
      ) : (
        <div className={clsx('mt-6 flex flex-1 flex-col justify-end', minHeight)}>
          <Skeleton className="w-full flex-1 rounded-ctl" />
        </div>
      )}
    </div>
  )
}

/** A record page: a wide column and a side column. */
export function DetailSkeleton({ label = 'Loading', className }) {
  return (
    <SkeletonRegion label={label} className={clsx('grid grid-cols-1 gap-6 lg:grid-cols-3', className)}>
      <div className="space-y-6 lg:col-span-2">
        <CardSkeleton lines={4} />
        <CardSkeleton lines={5} />
      </div>
      <div className="space-y-6">
        <CardSkeleton lines={5} />
        <CardSkeleton lines={2} />
      </div>
    </SkeletonRegion>
  )
}

function PageBody({ kpis = 4 }) {
  return (
    <>
      {kpis ? (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {Array.from({ length: kpis }, (_, i) => (
            <KPICardSkeleton key={i} />
          ))}
        </div>
      ) : null}
      <div className="overflow-hidden rounded-card bg-white shadow-card">
        <TableSkeletonRows />
      </div>
    </>
  )
}

function TableSkeletonRows({ rows = 7 }) {
  return (
    <div className="divide-y divide-line" aria-hidden="true">
      {Array.from({ length: rows }, (_, r) => (
        <div key={r} className="grid h-[60px] grid-cols-[2fr_1fr_1fr_1fr] items-center gap-6 px-6" style={fade(r, rows)}>
          {Array.from({ length: 4 }, (_, c) => (
            <Skeleton key={c} className={clsx('h-3', width(r, c))} />
          ))}
        </div>
      ))}
    </div>
  )
}

/** The content area of a page: header line, KPI row and a table. */
export function PageSkeleton({ label = 'Loading', header = false, kpis = 4, className }) {
  return (
    <SkeletonRegion label={label} className={clsx('space-y-6', className)}>
      {header ? (
        <div className="-mx-4 -mt-4 flex h-[76px] items-center justify-between border-b border-line bg-white px-4 md:-mx-6 md:-mt-6 md:px-6" aria-hidden="true">
          <Skeleton className="h-6 w-44" />
          <Skeleton className="h-9 w-9" />
        </div>
      ) : null}
      <PageBody kpis={kpis} />
    </SkeletonRegion>
  )
}

/** The whole app while sign-in is being checked, so the screen fills in instead of swapping. */
export function ShellSkeleton({ label = 'Loading', tone = 'light' }) {
  const dark = tone === 'dark'
  return (
    <div role="status" aria-busy="true" className="flex h-screen h-dvh overflow-hidden bg-canvas">
      <span className="sr-only">{label}</span>
      <div
        aria-hidden="true"
        className={clsx('hidden w-64 shrink-0 flex-col gap-2 px-4 pt-5 md:flex', dark ? 'bg-ink' : 'border-r border-line bg-white')}
      >
        <div className="mb-5 flex items-center gap-2.5">
          <Skeleton className={clsx('h-10 w-10', dark && 'opacity-10')} />
          <Skeleton className={clsx('h-3.5 w-24', dark && 'opacity-10')} />
        </div>
        {[0, 1, 2, 3, 4, 5].map((i) => (
          <div key={i} className="flex h-10 items-center gap-3 px-3" style={{ opacity: 1 - i * 0.13 }}>
            <Skeleton className={clsx('h-[18px] w-[18px]', dark && 'opacity-10')} />
            <Skeleton className={clsx('h-3', width(i, 1), dark && 'opacity-10')} />
          </div>
        ))}
      </div>
      <div className="min-w-0 flex-1 space-y-6 p-4 md:p-6" aria-hidden="true">
        <div className="-mx-4 -mt-4 flex h-[76px] items-center justify-between border-b border-line bg-white px-4 md:-mx-6 md:-mt-6 md:px-6">
          <Skeleton className="h-6 w-44" />
          <Skeleton className="h-9 w-9" />
        </div>
        <PageBody />
      </div>
    </div>
  )
}

/** Plain text lines. */
export function SkeletonLoader({ lines = 3, height = 'h-4' }) {
  return (
    <SkeletonRegion className="space-y-3">
      {Array.from({ length: lines }, (_, i) => (
        <Skeleton key={i} className={clsx(height, i === lines - 1 ? 'w-2/3' : 'w-full')} />
      ))}
    </SkeletonRegion>
  )
}
