'use client'

import { useEffect, useState } from 'react'
import { Badge, Button, Card, EmptyState, InlineNotice, LoadingSpinner, Pagination, Table, TableResultsCount } from '@webfudge/ui'
import InvoicePageHeader from './InvoicePageHeader'
import { INVOICE_STATUS } from '../lib/format'

/** Page shell shared by every Invoice screen: same spacing and header as Connect, Grow and Projects. */
export function Page({ title, subtitle, breadcrumb, showBack, actions, children }) {
  return (
    <div className="space-y-6 p-4 md:p-6">
      <InvoicePageHeader title={title} subtitle={subtitle} breadcrumb={breadcrumb} showBack={showBack} actions={actions} />
      {children}
    </div>
  )
}

export const KpiRow = ({ children }) => <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">{children}</div>

/** Error or success line from a caught error or a message. */
export function Notice({ tone = 'info', error, children, className }) {
  const body = error ? error.message || String(error) : children
  if (!body) return null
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
        {loading ? (
          <div className="flex justify-center p-12">
            <LoadingSpinner size="lg" message="Loading..." />
          </div>
        ) : list.length === 0 ? (
          empty
        ) : (
          <Table columns={columns} data={shown} keyField={keyField} variant="modernEmbedded" onRowClick={onRowClick} />
        )}
      </div>
      <Pagination currentPage={page} totalPages={totalPages} totalItems={list.length} itemsPerPage={pageSize} onPageChange={setPage} />
    </div>
  )
}

export function StatusBadge({ status, map = INVOICE_STATUS }) {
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

/** Cancel / confirm row at the bottom of a Modal. */
export function ModalActions({ children }) {
  return <div className="mt-5 flex items-center justify-end gap-2">{children}</div>
}

/** Label-above wrapper for anything that is not a shared field (read-only values, custom controls). */
export function Field({ label, hint, children }) {
  return (
    <div>
      <span className="mb-1.5 block text-xs font-medium text-ink-2">{label}</span>
      {children}
      {hint && <span className="mt-1 block text-xs text-ink-2">{hint}</span>}
    </div>
  )
}

export { EmptyState }
