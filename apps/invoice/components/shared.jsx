'use client'

import { useEffect, useState } from 'react'
import { Badge, INVOICE_STATUS, InlineNotice, Input, Pagination, Select, Table, TableResultsCount, TableSkeleton } from '@webfudge/ui'
import { WHEN } from '../lib/format'
import InvoicePageHeader from './InvoicePageHeader'

export { FilterModal, MoneyCell, NameCell, RowMenu, TextCell, useSaid } from '@webfudge/ui'

/** Page shell shared by every Invoice screen: same spacing and header as Connect, Grow and Projects. */
export function Page({ children, ...header }) {
  return (
    <div className="space-y-6 p-4 md:p-6">
      <InvoicePageHeader {...header} />
      {children}
    </div>
  )
}

/** Error or other line from a caught error or a message. */
export function Notice({ tone = 'info', error, children, className }) {
  const body = error ? error.message || String(error) : children
  if (!body) return null
  return <InlineNotice tone={error ? 'error' : tone} className={className}>{body}</InlineNotice>
}

/** White table card with loading, empty and paging, as on Grow's list pages. `count={false}` hides the line above. */
export function DataTable({ columns, rows, loading, empty, onRowClick, pageSize = 25, count = true }) {
  const list = rows || []
  const [page, setPage] = useState(1)
  const totalPages = Math.max(1, Math.ceil(list.length / pageSize))
  const at = Math.min(page, totalPages)
  return (
    <div className="space-y-3">
      {count ? <TableResultsCount count={list.length} loading={Boolean(loading)} /> : null}
      <div className="overflow-hidden rounded-card bg-white shadow-card">
        {loading ? <TableSkeleton columns={columns.length} /> : !list.length ? empty : (
          <Table columns={columns} data={list.slice((at - 1) * pageSize, at * pageSize)} keyField="id" variant="modernEmbedded" onRowClick={onRowClick} />
        )}
      </div>
      {totalPages > 1 ? <Pagination currentPage={at} totalPages={totalPages} totalItems={list.length} itemsPerPage={pageSize} onPageChange={setPage} /> : null}
    </div>
  )
}

export function StatusBadge({ status, map = INVOICE_STATUS }) {
  const [label, variant] = map[status] || [status, 'default']
  return <Badge variant={variant}>{label}</Badge>
}

/** Heading row inside a white card. */
export function CardHead({ title, hint, children }) {
  return (
    <div className="mb-4 flex min-h-8 flex-wrap items-center justify-between gap-3">
      <div className="min-w-0">
        <h2 className="text-base font-semibold text-ink">{title}</h2>
        {hint ? <p className="mt-0.5 text-xs text-ink-2">{hint}</p> : null}
      </div>
      {children}
    </div>
  )
}

/** "This month", "Last month" and so on, or two dates; `value` holds { when, from, to } for `rangeOf`. */
export function WhenField({ label, value, set }) {
  return (
    <>
      <Select label={label} value={value.when} onChange={(when) => set({ when, from: '', to: '' })} options={WHEN} placeholder="Any time" allowEmpty menuPortal />
      {value.when === 'dates' ? (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Input label="From" type="date" value={value.from} max={value.to || undefined} onChange={(e) => set({ from: e.target.value })} />
          <Input label="To" type="date" value={value.to} min={value.from || undefined} onChange={(e) => set({ to: e.target.value })} />
        </div>
      ) : null}
    </>
  )
}
