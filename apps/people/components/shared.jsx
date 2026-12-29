'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { Avatar, Badge, Button, Card, EmptyState, InlineNotice, LoadingSpinner, Modal, Pagination, Table, TableResultsCount, UpgradePrompt, planErrorDetails } from '@webfudge/ui'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import PeoplePageHeader from './PeoplePageHeader'
import { Form } from './form'
import { useViewer } from '../lib/viewer'
import { addMonths, initials, monthLabel, thisMonth } from '../lib/format'

/** Page shell shared by every People screen: same spacing and header as Grow, Work and Invoice. */
export function Page({ title, subtitle, breadcrumb, showBack, actions, children }) {
  return (
    <div className="space-y-6 p-4 md:p-6">
      <PeoplePageHeader title={title} subtitle={subtitle} breadcrumb={breadcrumb} showBack={showBack} actions={actions} />
      {children}
    </div>
  )
}

/**
 * Wraps a screen: it mounts once we know who is looking (so `me` is always set inside), and only for
 * people whose role has the area.
 */
export function screen(area, title, Component) {
  return function GuardedScreen(props) {
    const { me, error, can, reload } = useViewer()
    if (error) return <Page title={title}><Card><EmptyState title="This did not load" description={error.message} action={<Button rounded="pill" onClick={reload}>Try again</Button>} /></Card></Page>
    if (!me) return <Page title={title}><Loading /></Page>
    if (!can(area)) return <Page title={title}><Card><EmptyState title="Not available for your role" description="Ask an admin or HR if you need this." /></Card></Page>
    return <Component {...props} />
  }
}

export const KpiRow = ({ children }) => <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">{children}</div>

/** Error or success line from a caught error or a message. A plan limit shows the shared upgrade prompt. */
export function Notice({ tone = 'info', error, children, className }) {
  const body = error ? error.message || String(error) : children
  if (!body) return null
  const plan = error?.status === 402 ? planErrorDetails(error) : null
  if (plan) return <UpgradePrompt {...plan} compact className={className} />
  return <InlineNotice tone={error ? 'error' : tone} className={className}>{body}</InlineNotice>
}

export function Loading({ label = 'Loading...' }) {
  return (
    <Card>
      <div className="flex justify-center p-8">
        <LoadingSpinner size="lg" message={label} />
      </div>
    </Card>
  )
}

/** Count line + white table card, with loading, empty and paging, as on Grow's list pages. */
export function DataTable({ columns, rows, loading, empty, onRowClick, keyField = 'id', pageSize = 20, count }) {
  const list = rows || []
  const [page, setPage] = useState(1)
  const totalPages = Math.max(1, Math.ceil(list.length / pageSize))
  useEffect(() => { if (page > totalPages) setPage(1) }, [page, totalPages])
  const shown = list.slice((page - 1) * pageSize, page * pageSize)
  return (
    <div className="space-y-3">
      <TableResultsCount count={count ?? list.length} />
      <div className="overflow-hidden rounded-card bg-white shadow-card">
        {loading && !rows ? (
          <div className="flex justify-center p-12">
            <LoadingSpinner size="lg" message="Loading..." />
          </div>
        ) : list.length === 0 ? (
          empty
        ) : (
          <Table columns={columns} data={shown} keyField={keyField} variant="modernEmbedded" onRowClick={onRowClick} />
        )}
      </div>
      {list.length > pageSize ? <Pagination currentPage={page} totalPages={totalPages} totalItems={list.length} itemsPerPage={pageSize} onPageChange={setPage} /> : null}
    </div>
  )
}

export function StatusBadge({ status, map }) {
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

/** Avatar, name and one muted line: how a person looks in every list. */
export function PersonCell({ person, subtitle, href }) {
  const body = (
    <span className="flex min-w-0 items-center gap-3">
      <Avatar size="lg" alt={person?.name} fallback={initials(person?.name)} />
      <NameCell title={person?.name || 'Unknown'} subtitle={subtitle ?? person?.designation} />
    </span>
  )
  return href ? <Link href={href} className="block rounded-ctl hover:underline">{body}</Link> : body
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
export const RowActions = ({ children }) => <div className="flex justify-end gap-1">{children}</div>

/** Read-only label and value pairs on detail pages. */
export function Facts({ items, columns = 'sm:grid-cols-2' }) {
  return (
    <dl className={`grid grid-cols-1 gap-x-6 gap-y-4 ${columns}`}>
      {items.filter(Boolean).map(([label, value]) => (
        <div key={label} className="min-w-0">
          <dt className="text-xs text-ink-2">{label}</dt>
          <dd className="mt-0.5 break-words text-sm text-ink">{value == null || value === '' ? '–' : value}</dd>
        </div>
      ))}
    </dl>
  )
}

/** Divided list inside a card. `empty` is the one sentence shown when there is nothing. */
export function Rows({ items, empty, children }) {
  if (!items?.length) return <p className="py-2 text-sm text-ink-2">{empty}</p>
  return <ul className="divide-y divide-line">{items.map((x, i) => <li key={x.id ?? i} className="flex items-center justify-between gap-4 py-3">{children(x)}</li>)}</ul>
}

/** Dialog around the shared form. `open` is false, or the record being edited ({} for a new one). */
export function FormModal({ open, title, subtitle, size = 'lg', onClose, ...form }) {
  return (
    <Modal isOpen={Boolean(open)} onClose={onClose} title={title} subtitle={subtitle} size={size}>
      {open ? <Form key={open.id || 'new'} {...form} initial={form.initial || open} onCancel={onClose} /> : null}
    </Modal>
  )
}

/** Month stepper used by attendance and the leave calendar. */
export function MonthPicker({ month, onChange, allowFuture = false }) {
  return (
    <div className="inline-flex items-center gap-1">
      <Button variant="secondary" size="sm" rounded="pill" className="!px-2" aria-label="Previous month" onClick={() => onChange(addMonths(month, -1))}><ChevronLeft className="h-4 w-4" /></Button>
      <span className="min-w-[9rem] text-center text-sm font-medium text-ink" aria-live="polite">{monthLabel(month)}</span>
      <Button variant="secondary" size="sm" rounded="pill" className="!px-2" aria-label="Next month" disabled={!allowFuture && month >= thisMonth()} onClick={() => onChange(addMonths(month, 1))}><ChevronRight className="h-4 w-4" /></Button>
    </div>
  )
}

export { EmptyState }
