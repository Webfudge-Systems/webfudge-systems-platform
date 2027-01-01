'use client'

import { useEffect, useMemo, useState } from 'react'
import { TableSkeleton } from '../../feedback'
import { useTableColumnPreferences } from '../../hooks/useTableColumnPreferences'
import { useTableSort } from '../../hooks/useTableSort'
import { Pagination } from '../Pagination'
import { Table } from '../Table'
import { TableColumnPicker } from '../TableColumnPicker'
import { TableResultsCount } from '../TableEmptyBelow'
import { TableSortDropdown } from '../TableSortDropdown'
import { TabsWithActions } from '../TabsWithActions'

/**
 * A whole list page below the KPI cards: tabs, search, filter, column choice, sorting, resizable
 * table and paging, wired the way Fudge Grow's lead and client lists are.
 *
 * Columns are `{ key, label, render, width, minWidth, fixed, hidden, sortable, sortValue }`:
 * `fixed` always shows first, `hidden` starts switched off, and `actions` always shows last.
 * Choices are kept in this browser under `id`. `toolbar` takes any `TabsWithActions` prop.
 */
export function ListTable({ id, columns, rows = [], loading = false, toolbar, summary, defaultSort, onRowClick, empty, pageSize = 25 }) {
  const shape = columns.map((c) => `${c.key}${c.fixed ? '!' : ''}`).join()
  // The preferences hook reloads when these change, so they follow the columns themselves, not each render.
  const setup = useMemo(() => {
    const choices = columns.filter((c) => !c.fixed && c.key !== 'actions')
    const pick = (field) => Object.fromEntries(columns.filter((c) => c[field]).map((c) => [c.key, c[field]]))
    return {
      choices: choices.map(({ key, label }) => ({ key, label })),
      fixedNames: columns.filter((c) => c.fixed).map((c) => c.label).join(' and '),
      reorderableKeys: choices.map((c) => c.key),
      defaultVisibility: Object.fromEntries(choices.map((c) => [c.key, !c.hidden])),
      defaultWidths: pick('width'),
      minWidths: pick('minWidth'),
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [shape])
  const prefs = useTableColumnPreferences({
    visibilityStorageKey: `${id}.tableColumnVisibility`,
    orderStorageKey: `${id}.tableColumnOrder`,
    widthsStorageKey: `${id}.tableColumnWidths`,
    reorderableKeys: setup.reorderableKeys,
    defaultVisibility: setup.defaultVisibility,
    defaultWidths: setup.defaultWidths,
    minWidths: setup.minWidths,
  })
  const sort = useTableSort({ storageKey: `${id}.tableSort`, defaultRules: defaultSort })
  const [sortOpen, setSortOpen] = useState(false)
  const [page, setPage] = useState(1)
  const { columnPickerOpen, setColumnPickerOpen, toolbarRef } = prefs

  useEffect(() => {
    if (!columnPickerOpen && !sortOpen) return undefined
    const close = (e) => {
      if (e.type === 'keydown' ? e.key !== 'Escape' : toolbarRef.current?.contains(e.target)) return
      setColumnPickerOpen(false)
      setSortOpen(false)
    }
    document.addEventListener('mousedown', close)
    document.addEventListener('keydown', close)
    return () => {
      document.removeEventListener('mousedown', close)
      document.removeEventListener('keydown', close)
    }
  }, [columnPickerOpen, sortOpen, setColumnPickerOpen, toolbarRef])

  const byKey = Object.fromEntries(columns.map((c) => [c.key, c]))
  const sortable = columns.filter((c) => c.key !== 'actions' && c.sortable !== false)
  const shown = [
    ...columns.filter((c) => c.fixed),
    ...prefs.columnOrder.filter((key) => prefs.columnVisibility[key] && byKey[key]).map((key) => byKey[key]),
    ...(byKey.actions ? [{ ...byKey.actions, resizable: false }] : []),
  ]
  const sorted = sort.sortData(rows, (row, key) => (byKey[key]?.sortValue ? byKey[key].sortValue(row) : row[key]))
  const totalPages = Math.max(1, Math.ceil(sorted.length / pageSize))
  const at = Math.min(page, totalPages)

  return (
    <>
      {toolbar ? (
        <div className="relative" ref={toolbarRef}>
          <TabsWithActions
            showColumnVisibility
            columnVisibilityTitle="Show or hide columns"
            onColumnVisibilityClick={() => { setSortOpen(false); setColumnPickerOpen((open) => !open) }}
            showSort
            sortTitle="Sort"
            hasActiveSort={sort.hasActiveSort}
            onSortClick={() => { setColumnPickerOpen(false); setSortOpen((open) => !open) }}
            {...toolbar}
          />
          <TableSortDropdown
            open={sortOpen}
            sortRules={sort.sortRules}
            columnOptions={sortable.map(({ key, label }) => ({ key, label }))}
            onAddRule={sort.addSortRule}
            onRemoveRule={sort.removeSortRule}
            onSetDirection={sort.setRuleDirection}
            onMoveRule={sort.moveSortRule}
            onClear={sort.clearSort}
            maxRules={sort.maxRules}
          />
          <TableColumnPicker
            open={columnPickerOpen}
            description={`${setup.fixedNames} always shows. Drag the grip to change the order, and drag a column's edge in the table to resize it.`}
            reorderableRows={setup.choices}
            columnVisibility={prefs.columnVisibility}
            columnOrder={prefs.columnOrder}
            columnDropIndicator={prefs.columnDropIndicator}
            onSetVisible={prefs.setColumnVisible}
            onDragStart={prefs.handleColumnDragStart}
            onDragEnd={prefs.handleColumnDragEnd}
            onRowDragOver={prefs.handleColumnRowDragOver}
            onListDragLeave={prefs.handleColumnListDragLeave}
            onDrop={prefs.handleColumnDrop}
            onReset={prefs.resetColumnTablePreferences}
          />
        </div>
      ) : null}
      <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-1">
          <TableResultsCount count={sorted.length} loading={loading} />
          {summary && !loading ? <p className="text-sm text-ink-2">{summary}</p> : null}
        </div>
        <div className="overflow-hidden rounded-card bg-white shadow-card">
          {loading ? <TableSkeleton columns={shown.length} /> : !sorted.length ? empty : (
            <Table
              columns={sort.bindSortableColumns(shown, sortable.map((c) => c.key))}
              data={sorted.slice((at - 1) * pageSize, at * pageSize)}
              keyField="id"
              variant="modernEmbedded"
              onRowClick={onRowClick}
              {...prefs.tableResizeProps}
            />
          )}
        </div>
        {totalPages > 1 ? <Pagination currentPage={at} totalPages={totalPages} totalItems={sorted.length} itemsPerPage={pageSize} onPageChange={setPage} /> : null}
      </div>
    </>
  )
}

export default ListTable
