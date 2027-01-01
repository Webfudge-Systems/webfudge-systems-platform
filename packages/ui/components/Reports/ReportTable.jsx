'use client'

import { useState } from 'react'
import { Download } from 'lucide-react'
import { useTableSort } from '../../hooks/useTableSort'
import { Button } from '../Button'
import { Pagination } from '../Pagination'
import { Table } from '../Table'
import { cellText, rawValue } from './cells'
import { downloadTableCsv } from './exportReport'

/**
 * One table of a report: heading, sortable columns, paging and its own CSV button. Takes the same section
 * the export uses, so the page and the files always show the same numbers.
 */
export function ReportTable({ section, report, empty = 'Nothing in this period.', onRowClick, actions, pageSize = 8 }) {
  const { title, hint, columns, rows } = section
  const sort = useTableSort()
  const [page, setPage] = useState(1)
  const byKey = Object.fromEntries(columns.map((c) => [c.key, c]))
  const sorted = sort.sortData(rows, (row, key) => (byKey[key].sortValue ? byKey[key].sortValue(row) : rawValue(byKey[key], row)))
  const pages = Math.max(1, Math.ceil(sorted.length / pageSize))
  const at = Math.min(page, pages)
  const shown = columns.filter((c) => c.page !== false).map((c, i) => ({
    key: c.key,
    label: c.label,
    render: (_, row) => (c.render ? c.render(row) : <span className={`text-sm tabular-nums ${i === 0 || c.strong ? 'font-semibold text-ink' : 'text-ink-2'} ${i && c.type !== undefined ? 'whitespace-nowrap' : i ? '' : 'inline-block min-w-32'}`}>{cellText(c, row)}</span>),
  }))
  return (
    <section className="overflow-hidden rounded-card bg-white shadow-card">
      <div className="flex flex-wrap items-center justify-between gap-3 px-6 pb-2 pt-5">
        <div className="min-w-0">
          <h2 className="text-base font-semibold text-ink">{title}</h2>
          {hint ? <p className="mt-0.5 text-xs text-ink-2">{hint}</p> : null}
        </div>
        <div className="flex items-center gap-2">
          {actions}
          {rows.length ? (
            <Button variant="ghost" size="sm" rounded="pill" className="!h-9 !w-9 !p-0" aria-label={`Download ${title} as CSV`} title="Download this table as CSV" onClick={() => downloadTableCsv(section, report)}>
              <Download className="h-4 w-4" aria-hidden />
            </Button>
          ) : null}
        </div>
      </div>
      {rows.length ? (
        <Table variant="modernEmbedded" columns={sort.bindSortableColumns(shown, columns.map((c) => c.key))} data={sorted.slice((at - 1) * pageSize, at * pageSize)} onRowClick={onRowClick} />
      ) : <p className="px-6 pb-6 pt-1 text-sm text-ink-2">{empty}</p>}
      {pages > 1 ? <div className="px-6 py-4"><Pagination currentPage={at} totalPages={pages} totalItems={sorted.length} itemsPerPage={pageSize} onPageChange={setPage} /></div> : null}
    </section>
  )
}
