'use client'

import { useCallback, useEffect, useState } from 'react'
import { Avatar, Badge, Button, INVOICE_STATUS, InlineNotice, Input, Modal, MoreMenu, Pagination, Select, Table, TableResultsCount, TableSkeleton } from '@webfudge/ui'
import { Filter } from 'lucide-react'
import { WHEN } from '../lib/format'
import InvoicePageHeader from './InvoicePageHeader'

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

/** Short result of an action, shown in the corner: const [note, say] = useSaid(); say('Saved.') or say(error). */
export function useSaid() {
  const [said, setSaid] = useState(null)
  const say = useCallback((what) => setSaid(what instanceof Error ? { tone: 'error', text: what.message || 'That did not work. Please try again.' } : { tone: 'success', text: what }), [])
  useEffect(() => {
    if (!said) return undefined
    const t = setTimeout(() => setSaid(null), said.tone === 'error' ? 9000 : 5000)
    return () => clearTimeout(t)
  }, [said])
  return [said?.text ? <InlineNotice key="said" floating tone={said.tone}>{said.text}</InlineNotice> : null, say]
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

/** First column of a list: who, and a quiet line under it. */
export function NameCell({ title, subtitle, badge }) {
  return (
    <div className="flex min-w-0 max-w-[22rem] items-center gap-3">
      <Avatar size="sm" fallback={String(title || '?').charAt(0).toUpperCase()} alt="" className="shrink-0" />
      <div className="min-w-0">
        <p className="flex items-center gap-2 text-sm font-semibold text-ink"><span className="truncate">{title}</span>{badge}</p>
        {subtitle ? <p className="truncate text-xs text-ink-2">{subtitle}</p> : null}
      </div>
    </div>
  )
}

/** Plain text and money cells, so every list lines up the same way. */
export const TextCell = ({ children }) => <span className="whitespace-nowrap text-sm text-ink-2">{children}</span>
export const MoneyCell = ({ children, strong = true }) => <span className={`whitespace-nowrap text-sm tabular-nums ${strong ? 'font-semibold text-ink' : 'text-ink-2'}`}>{children}</span>

/** The "…" menu of a row; opening it does not open the row. */
export function RowMenu({ items, label }) {
  return (
    // The shared button has an outline that is too heavy when it repeats on every row.
    <span className="flex justify-end [&>button]:!border-transparent [&>button]:!bg-transparent" onClick={(e) => e.stopPropagation()}>
      <MoreMenu items={items} label={label} />
    </span>
  )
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

/** Filters of a list, applied together: children get (draft, set) and `none` is the empty filter. */
export function FilterModal({ isOpen, onClose, title, value, none, onApply, children }) {
  const [draft, setDraft] = useState(value)
  useEffect(() => { if (isOpen) setDraft(value) }, [isOpen, value])
  const apply = (next) => { onApply(next); onClose() }
  return (
    <Modal isOpen={isOpen} onClose={onClose} title={title} icon={Filter}>
      <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); apply(draft) }}>
        {children(draft, (patch) => setDraft((f) => ({ ...f, ...patch })))}
        <Modal.Footer>
          <Button type="button" variant="ghost" rounded="pill" className="mr-auto" onClick={() => apply(none)}>Clear all</Button>
          <Button type="button" variant="secondary" rounded="pill" onClick={onClose}>Cancel</Button>
          <Button type="submit" rounded="pill">Apply</Button>
        </Modal.Footer>
      </form>
    </Modal>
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
