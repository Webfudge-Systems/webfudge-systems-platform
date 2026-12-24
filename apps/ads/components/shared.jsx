'use client'

import { Badge, Button, Card, EmptyState, LoadingSpinner, Table, TableResultsCount } from '@webfudge/ui'
import AdsPageHeader from './AdsPageHeader'

/** Page shell shared by every Ads screen: same spacing and header as Grow's list pages. Content fills the full width. */
export function Page({ title, subtitle, breadcrumb, showBack, actions, children }) {
  return (
    <div className="space-y-6 p-4 md:p-6">
      <AdsPageHeader title={title} subtitle={subtitle} breadcrumb={breadcrumb} showBack={showBack} actions={actions} />
      {children}
    </div>
  )
}

export const KpiRow = ({ children }) => <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">{children}</div>

const TONES = {
  info: 'bg-sky-soft text-sky-ink',
  success: 'bg-sage text-sage-ink',
  warning: 'bg-sand-soft text-sand-ink',
  error: 'bg-rose-soft text-rose-ink',
}

export function Notice({ tone = 'info', children, ...props }) {
  if (!children) return null
  return (
    <div role={tone === 'error' ? 'alert' : 'status'} className={`rounded-ctl px-4 py-3 text-sm ${TONES[tone]}`} {...props}>
      {children}
    </div>
  )
}

/** Shown on every screen while accounts run through the mock provider: numbers are sample data, nothing is spent. */
export function TestModeNotice({ className = '' }) {
  return (
    <Notice tone="warning" className={className} data-testid="test-mode">
      Test mode: this workspace shows sample ad data and spends no money. Live Meta and Google access is not switched on yet.
    </Notice>
  )
}

export function AccessNote({ title, children }) {
  return (
    <Page title={title}>
      <Card>
        <EmptyState title="Not available for your role" description={children} />
      </Card>
    </Page>
  )
}

/** Label above a field, with an optional one-sentence hint. */
export const Field = ({ label, hint, children }) => (
  <label className="block">
    <span className="mb-1.5 block text-xs font-medium text-ink-2">{label}</span>
    {children}
    {hint && <span className="mt-1 block text-xs text-ink-2">{hint}</span>}
  </label>
)

/** Count line + white table card, with loading and empty states, as on Grow's list pages. */
export function DataTable({ columns, rows, loading, empty, count, onRowClick, keyField = 'id' }) {
  const list = rows || []
  return (
    <div className="space-y-3">
      <TableResultsCount count={count ?? list.length} />
      <div className="overflow-hidden rounded-card bg-white shadow-card">
        {loading ? (
          <div className="flex justify-center p-12">
            <LoadingSpinner size="lg" message="Loading..." />
          </div>
        ) : list.length === 0 ? (
          empty
        ) : (
          <Table columns={columns} data={list} keyField={keyField} variant="modernEmbedded" onRowClick={onRowClick} />
        )}
      </div>
    </div>
  )
}

export function StatusBadge({ map, status }) {
  const [label, variant] = map[status] || [status, 'default']
  return <Badge variant={variant}>{label}</Badge>
}

export function NameCell({ title, subtitle }) {
  return (
    <div className="min-w-0 max-w-md">
      <p className="truncate font-semibold text-ink">{title}</p>
      {subtitle ? <p className="truncate text-xs text-ink-2">{subtitle}</p> : null}
    </div>
  )
}

/** Icon-only row action; stops the row click. */
export function RowAction({ label, icon: Icon, danger, onClick, ...props }) {
  return (
    <Button
      variant="ghost"
      size="sm"
      rounded="pill"
      aria-label={label}
      title={label}
      className={danger ? '!px-2 !text-rose-ink hover:!bg-rose-soft' : '!px-2'}
      onClick={(e) => {
        e.stopPropagation()
        onClick?.(e)
      }}
      {...props}
    >
      <Icon className="h-4 w-4" />
    </Button>
  )
}
