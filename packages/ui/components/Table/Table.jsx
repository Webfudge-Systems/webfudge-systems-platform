'use client'

import { Fragment, useCallback, useMemo, useRef } from 'react'
import { clsx } from 'clsx'
import { useRowEntrance } from '../../hooks/useMotion'
import { ArrowDown, ArrowUp, ArrowUpDown } from 'lucide-react'

const DEFAULT_MIN_COL_WIDTH = 72

function parseWidthPx(width) {
  if (typeof width === 'number' && Number.isFinite(width)) return width
  if (typeof width === 'string') {
    const m = width.match(/^(\d+(?:\.\d+)?)px$/)
    if (m) return Number(m[1])
  }
  return null
}

function columnKey(column, index) {
  return column.key ?? String(index)
}

function widthStyle(px, { resizable = false, flexGrow = false } = {}) {
  if (flexGrow && resizable) {
    if (px) return { minWidth: px, width: 'auto' }
    return { minWidth: DEFAULT_MIN_COL_WIDTH, width: 'auto' }
  }
  if (!px) return {}
  if (resizable) {
    return { width: px, minWidth: px }
  }
  return {
    width: px,
    minWidth: px,
    maxWidth: px,
  }
}

function SortHeaderIndicator({ direction, priority }) {
  return (
    <span className="ml-1.5 inline-flex shrink-0 items-center gap-0.5">
      {!direction ? (
        <ArrowUpDown className="h-3.5 w-3.5 text-ink-3 opacity-0 transition-opacity group-hover/th:opacity-100" aria-hidden />
      ) : direction === 'asc' ? (
        <ArrowUp className="h-3.5 w-3.5 text-accent" aria-hidden />
      ) : (
        <ArrowDown className="h-3.5 w-3.5 text-accent" aria-hidden />
      )}
      {priority != null && priority > 1 ? (
        <span
          className="flex h-4 min-w-[1rem] items-center justify-center rounded-full bg-accent-soft px-1 text-[10px] font-semibold leading-none text-accent"
          title={`Sort priority ${priority}`}
        >
          {priority}
        </span>
      ) : null}
    </span>
  )
}

export function Table({
  columns = [],
  data = [],
  className,
  headerClassName,
  bodyClassName,
  rowClassName,
  getRowClassName,
  onRowClick,
  /** Optional row rendered immediately after each data row (e.g. expandable detail). */
  renderAfterRow,
  keyField = 'id',
  variant = 'default',
  /** Enable drag-to-resize on column header edges. */
  resizableColumns = false,
  /** Pixel widths keyed by column `key` (controlled). */
  columnWidths = {},
  onColumnWidthsChange,
  /** Called once when a resize drag ends (useful for persisting without writing every mousemove). */
  onColumnResizeEnd,
  minColumnWidth = DEFAULT_MIN_COL_WIDTH,
  /** Keep the header row pinned while the body scrolls (pass `maxHeightClass`, e.g. max-h-[560px]). */
  stickyHeader = false,
  maxHeightClass = 'max-h-[600px]',
  /** Optional `<tr>` rows rendered in a `<tfoot>` (totals). */
  footer = null,
  ...props
}) {
  const resizingRef = useRef(null)
  const widthsRef = useRef(columnWidths)
  const bodyRef = useRowEntrance(data.length > 0)
  widthsRef.current = columnWidths

  const variants = {
    default: {
      container: 'overflow-x-auto bg-white',
      table: 'min-w-full divide-y divide-line',
      header: 'bg-white',
      headerCell: 'px-6 py-3 text-left text-xs font-normal text-ink-3',
      body: 'bg-white divide-y divide-line',
      row: 'hover:bg-canvas/70 transition-colors duration-150',
      cell: 'px-6 py-4 text-sm text-ink',
    },
    modern: {
      container: 'overflow-x-auto bg-white rounded-card shadow-card',
      table: 'min-w-full',
      header: 'bg-white border-b border-line',
      headerCell: 'px-6 py-4 text-left text-xs font-normal text-ink-3',
      body: 'bg-white divide-y divide-line',
      row: 'hover:bg-canvas/70 transition-colors duration-150 group',
      cell: 'px-6 py-4 text-sm text-ink-2 group-hover:text-ink',
    },
    compact: {
      container: 'overflow-x-auto bg-white',
      table: 'min-w-full',
      header: 'bg-white border-b border-line',
      headerCell: 'px-4 py-3 text-left text-xs font-normal text-ink-3',
      body: 'bg-white divide-y divide-line',
      row: 'hover:bg-canvas/70 transition-colors',
      cell: 'px-4 py-3 text-sm text-ink-2',
    },
    /** Same as modern but no outer border/radius — use inside `rounded-xl border` shell with `TableEmptyBelow`. */
    modernEmbedded: {
      container: 'overflow-x-auto bg-white',
      table: 'min-w-full',
      header: 'bg-white border-b border-line',
      headerCell: 'px-6 py-4 text-left text-xs font-normal text-ink-3',
      body: 'bg-white divide-y divide-line',
      row: 'hover:bg-canvas/70 transition-colors duration-150 group',
      cell: 'px-6 py-4 text-sm text-ink-2 group-hover:text-ink',
    },
  }

  const styles = variants[variant] || variants.default

  const resolveWidthPx = useCallback(
    (column, index) => {
      const key = columnKey(column, index)
      const fromState = columnWidths[key]
      if (typeof fromState === 'number' && Number.isFinite(fromState)) return fromState
      return parseWidthPx(column.width)
    },
    [columnWidths]
  )

  const setColumnWidth = useCallback(
    (key, px) => {
      if (!onColumnWidthsChange) return
      onColumnWidthsChange({ ...columnWidths, [key]: px })
    },
    [columnWidths, onColumnWidthsChange]
  )

  const startResize = useCallback(
    (event, column, index, thEl) => {
      if (!resizableColumns || column.resizable === false) return
      event.preventDefault()
      event.stopPropagation()

      const key = columnKey(column, index)
      const colMin = column.minWidth ?? minColumnWidth
      const startX = event.clientX
      const startW = resolveWidthPx(column, index) ?? thEl.offsetWidth

      resizingRef.current = { key, startX, startW, colMin }

      const onMove = (ev) => {
        const r = resizingRef.current
        if (!r) return
        const delta = ev.clientX - r.startX
        const next = Math.max(r.colMin, Math.round(r.startW + delta))
        setColumnWidth(r.key, next)
      }

      const onUp = () => {
        resizingRef.current = null
        document.removeEventListener('mousemove', onMove)
        document.removeEventListener('mouseup', onUp)
        document.body.style.cursor = ''
        document.body.style.userSelect = ''
        onColumnResizeEnd?.(widthsRef.current)
      }

      document.body.style.cursor = 'col-resize'
      document.body.style.userSelect = 'none'
      document.addEventListener('mousemove', onMove)
      document.addEventListener('mouseup', onUp)
    },
    [minColumnWidth, onColumnResizeEnd, resizableColumns, resolveWidthPx, setColumnWidth]
  )

  const tableMinWidthPx = useMemo(() => {
    if (!resizableColumns || columns.length === 0) return undefined
    return columns.reduce((sum, column, index) => {
      if (column.flexGrow) return sum + (resolveWidthPx(column, index) ?? DEFAULT_MIN_COL_WIDTH)
      const w = resolveWidthPx(column, index)
      return sum + (w ?? 120)
    }, 0)
  }, [columns, resizableColumns, resolveWidthPx])

  return (
    <div className={clsx(styles.container, stickyHeader && clsx('overflow-y-auto', maxHeightClass), 'transition-shadow duration-300')}>
      <table
        className={clsx(styles.table, resizableColumns && 'table-fixed')}
        style={
          tableMinWidthPx
            ? { minWidth: tableMinWidthPx, width: '100%' }
            : undefined
        }
        {...props}
      >
        <thead className={clsx(styles.header, headerClassName)}>
          <tr>
            {columns.map((column, index) => {
              const key = columnKey(column, index)
              const title = column.title || column.label || ''
              const isSortable = Boolean(column.sortable && column.onHeaderClick)
              const px = resolveWidthPx(column, index)
              const canResize = resizableColumns && column.resizable !== false
              const colWidthStyle = widthStyle(px, {
                resizable: resizableColumns,
                flexGrow: Boolean(column.flexGrow),
              })

              return (
                <th
                  key={key}
                  className={clsx(
                    styles.headerCell,
                    stickyHeader && 'sticky top-0 z-10 bg-white',
                    isSortable && 'group/th',
                    canResize && 'relative select-none',
                    column.headerClassName
                  )}
                  style={colWidthStyle}
                  aria-sort={
                    column.sortDirection === 'asc'
                      ? 'ascending'
                      : column.sortDirection === 'desc'
                        ? 'descending'
                        : isSortable
                          ? 'none'
                          : undefined
                  }
                >
                  {isSortable ? (
                    <button
                      type="button"
                      className={clsx(
                        'inline-flex max-w-full items-center text-left transition-colors hover:text-ink focus:outline-none focus-visible:ring-2 focus-visible:ring-accent/30 rounded-sm',
                        canResize && 'pr-2'
                      )}
                      onClick={(event) => column.onHeaderClick?.(event)}
                      title="Click to sort. Shift+click to add another sort column."
                    >
                      <span className="truncate">{title}</span>
                      <SortHeaderIndicator
                        direction={column.sortDirection}
                        priority={column.sortPriority}
                      />
                    </button>
                  ) : (
                    <span className={clsx(canResize && 'block truncate pr-2')}>{title}</span>
                  )}
                  {canResize ? (
                    <span
                      role="separator"
                      aria-orientation="vertical"
                      aria-label={`Resize ${title || 'column'}`}
                      // The last one stays inside the table, or the table would get a scrollbar for 4 empty pixels.
                      className={clsx(
                        'absolute right-0 top-0 z-10 h-full w-2 cursor-col-resize touch-none before:absolute before:inset-y-3 before:left-1/2 before:w-px before:-translate-x-1/2 before:rounded-full before:bg-line hover:before:w-0.5 hover:before:bg-accent active:before:bg-accent',
                        index < columns.length - 1 && 'translate-x-1/2'
                      )}
                      onMouseDown={(event) =>
                        startResize(event, column, index, event.currentTarget.parentElement)
                      }
                      onDoubleClick={(event) => {
                        event.preventDefault()
                        event.stopPropagation()
                        const def = parseWidthPx(column.defaultWidth)
                        if (def) setColumnWidth(key, def)
                      }}
                    />
                  ) : null}
                </th>
              )
            })}
          </tr>
        </thead>
        <tbody ref={bodyRef} className={clsx('fudge-rows', styles.body, bodyClassName)}>
          {data.map((row, rowIndex) => {
            const rk = row[keyField] ?? row.id ?? rowIndex
            return (
              <Fragment key={rk}>
                <tr
                  style={{ '--i': Math.min(rowIndex, 14) }}
                  className={clsx(
                    styles.row,
                    onRowClick && 'cursor-pointer',
                    rowClassName,
                    getRowClassName?.(row, rowIndex)
                  )}
                  onClick={() => onRowClick && onRowClick(row, rowIndex)}
                >
                  {columns.map((column, colIndex) => {
                    const cellPx = resolveWidthPx(column, colIndex)
                    const clipCell = resizableColumns && column.overflow !== 'visible'
                    return (
                      <td
                        key={columnKey(column, colIndex)}
                        className={clsx(
                          styles.cell,
                          clipCell && 'overflow-hidden',
                          column.className
                        )}
                        style={widthStyle(cellPx, {
                          resizable: resizableColumns,
                          flexGrow: Boolean(column.flexGrow),
                        })}
                      >
                        {column.render
                          ? column.render(row[column.key], row, rowIndex)
                          : row[column.key]}
                      </td>
                    )
                  })}
                </tr>
                {renderAfterRow ? renderAfterRow(row, rowIndex) : null}
              </Fragment>
            )
          })}
        </tbody>
        {footer ? <tfoot className="border-t border-line bg-white">{footer}</tfoot> : null}
      </table>
    </div>
  )
}

export default Table
