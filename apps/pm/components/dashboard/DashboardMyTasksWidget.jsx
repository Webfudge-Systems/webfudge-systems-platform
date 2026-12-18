'use client'

import { useMemo } from 'react'
import { useRouter } from 'next/navigation'
import {
  Card,
  Button,
  EmptyState,
  LoadingSpinner,
  Table,
  TableCellCreated,
  formatRelativeTime,
  formatTableDate,
} from '@webfudge/ui'
import { CheckSquare, ChevronRight, ArrowUpRight, FolderKanban } from 'lucide-react'
import { isTaskDueOverdue, parseDisplayDate } from '@webfudge/utils'
import { PMStatusBadge } from '../PMStatusBadge'
import { usePmTableSort } from '../../hooks/usePmTableSort'

const DASHBOARD_TASK_SORT_STORAGE_KEY = 'pm.dashboard.myTasks.sort'

const TERMINAL_STATUSES = new Set(['COMPLETED', 'CANCELLED'])

export function isOpenDashboardTask(task) {
  return task && !TERMINAL_STATUSES.has(task.strapiStatus)
}

/** Open tasks assigned to the user — overdue first, then due date, then recently updated. */
export function sortDashboardMyTasks(tasks) {
  const list = (tasks || []).filter(isOpenDashboardTask)
  list.sort((a, b) => {
    const aOver = isTaskOverdue(a)
    const bOver = isTaskOverdue(b)
    if (aOver !== bOver) return aOver ? -1 : 1
    const aParsed = a.dueDate ? parseDisplayDate(a.dueDate) : null
    const bParsed = b.dueDate ? parseDisplayDate(b.dueDate) : null
    const aDue = aParsed ? aParsed.getTime() : Number.POSITIVE_INFINITY
    const bDue = bParsed ? bParsed.getTime() : Number.POSITIVE_INFINITY
    if (aDue !== bDue) return aDue - bDue
    const aUpd = a.updatedAt ? new Date(a.updatedAt).getTime() : 0
    const bUpd = b.updatedAt ? new Date(b.updatedAt).getTime() : 0
    return bUpd - aUpd
  })
  return list
}

function isTaskOverdue(task) {
  return isTaskDueOverdue(task?.dueDate, task?.strapiStatus)
}

function taskSubtitle(row) {
  const parts = []
  const desc = (row.description || '').trim()
  if (desc) parts.push(desc)
  if (row.recurrenceSummary) parts.push(row.recurrenceSummary)
  return parts.length ? parts.join(' · ') : null
}

function DashboardTaskNameCell({ row }) {
  const initial = (row.name || 'T').trim().charAt(0).toUpperCase() || 'T'
  const subtitle = taskSubtitle(row)
  const overdue = isTaskOverdue(row)

  return (
    <div className="flex min-w-0 items-start gap-3 py-0.5">
      <span
        className="mt-0.5 grid h-7 w-7 shrink-0 place-items-center rounded-full bg-canvas text-xs font-semibold text-ink-2"
        aria-hidden
      >
        {initial}
      </span>
      <div className="min-w-0 flex-1">
        <p
          className="truncate text-sm font-semibold leading-snug text-ink"
          title={row.name}
        >
          {row.name}
        </p>
        {subtitle ? (
          <p className="mt-0.5 line-clamp-1 text-xs text-ink-2" title={subtitle}>
            {subtitle}
          </p>
        ) : (
          <p className="mt-0.5 text-xs text-ink-3">No description</p>
        )}
      </div>
    </div>
  )
}

function DashboardProjectCell({ row, router }) {
  if (row.project) {
    const slugOrId = row.projectSlug || row.projectId
    return (
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation()
          if (slugOrId != null && slugOrId !== '') {
            router.push(`/projects/${slugOrId}`)
          }
        }}
        title={`Open project: ${row.project}`}
        className="inline-flex max-w-full items-center gap-1.5 rounded-pill bg-canvas px-2.5 py-1 text-left text-xs font-medium text-ink-2 transition hover:text-ink"
      >
        <FolderKanban className="h-3.5 w-3.5 shrink-0 text-ink-3" aria-hidden />
        <span className="min-w-0 truncate">{row.project}</span>
      </button>
    )
  }

  return (
    <span className="inline-flex items-center gap-1.5 rounded-pill bg-canvas px-2.5 py-1 text-xs font-medium text-ink-3">
      <FolderKanban className="h-3.5 w-3.5 shrink-0 text-ink-3" aria-hidden />
      No project
    </span>
  )
}

function DashboardDueDateCell({ row }) {
  const overdue = isTaskOverdue(row)
  if (!row.dueDate) {
    return <span className="text-sm font-medium text-ink-3">—</span>
  }

  const dateLabel = formatTableDate(row.dueDate, { dateMode: 'calendar' })
  const displayDate = dateLabel === 'N/A' ? '—' : dateLabel
  const relative = formatRelativeTime(row.dueDate, { dateMode: 'calendar' })

  return (
    <div className="text-right sm:text-left">
      <p
        className={`text-sm font-medium tabular-nums ${overdue ? 'text-rose-ink' : 'text-ink'}`}
      >
        {displayDate}
      </p>
      {relative ? (
        <p className="mt-0.5 text-xs text-ink-3">
          {relative}
        </p>
      ) : null}
    </div>
  )
}

export default function DashboardMyTasksWidget({
  tasks = [],
  totalCount,
  loading = false,
  className = '',
}) {
  const router = useRouter()
  const defaultOrdered = useMemo(() => sortDashboardMyTasks(tasks), [tasks])
  const {
    sortedData: userSorted,
    bindSortableColumns,
    hasActiveSort,
  } = usePmTableSort({
    entity: 'task',
    storageKey: DASHBOARD_TASK_SORT_STORAGE_KEY,
    data: defaultOrdered,
  })
  const visible = hasActiveSort ? userSorted : defaultOrdered
  const total = typeof totalCount === 'number' ? totalCount : (tasks?.length ?? 0)
  const showing = visible.length

  const columns = useMemo(
    () => [
      {
        key: 'name',
        label: 'Task name',
        width: '42%',
        headerClassName: 'w-[42%]',
        className: 'align-middle py-3.5',
        render: (_, row) => <DashboardTaskNameCell row={row} />,
      },
      {
        key: 'project',
        label: 'Project',
        width: '20%',
        headerClassName: 'w-[20%]',
        className: 'align-middle py-3.5',
        render: (_, row) => <DashboardProjectCell row={row} router={router} />,
      },
      {
        key: 'dueDate',
        label: 'Due date',
        width: '20%',
        headerClassName: 'w-[20%]',
        className: 'align-middle py-3.5',
        render: (_, row) => <DashboardDueDateCell row={row} />,
      },
      {
        key: 'status',
        label: 'Status',
        width: '18%',
        headerClassName: 'w-[18%]',
        className: 'align-middle py-3.5',
        render: (_, row) => (
          <PMStatusBadge
            status={isTaskOverdue(row) ? 'OVERDUE' : row.strapiStatus}
            type="task"
            className="whitespace-nowrap"
          />
        ),
      },
    ],
    [router]
  )

  const sortableColumns = useMemo(
    () => bindSortableColumns(columns),
    [columns, bindSortableColumns]
  )

  return (
    <Card className={`flex h-full min-h-0 flex-col p-6 ${className}`}>
      <div className="mb-3 flex shrink-0 items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-lg font-semibold text-ink">My Tasks</h2>
            {showing > 0 ? (
              <span className="text-xs font-medium tabular-nums text-ink-3">
                {showing}
              </span>
            ) : null}
          </div>
          <p className="mt-0.5 text-xs text-ink-2">Open tasks assigned to you</p>
        </div>
        <button
          type="button"
          onClick={() => router.push('/my-tasks')}
          aria-label="View all my tasks"
          title="View all"
          className="grid h-8 w-8 shrink-0 place-items-center rounded-full border border-line bg-white text-ink transition-colors hover:border-ink hover:bg-ink hover:text-white"
        >
          <ArrowUpRight className="h-3.5 w-3.5" strokeWidth={1.8} />
        </button>
      </div>

      {loading ? (
        <div className="flex flex-1 items-center justify-center py-12">
          <LoadingSpinner size="md" message="Loading tasks…" />
        </div>
      ) : showing === 0 ? (
        <EmptyState
          icon={CheckSquare}
          title="No open tasks"
          description="Completed and cancelled tasks are hidden here. View all tasks on My Tasks."
          className="flex flex-1 flex-col justify-center py-12"
          action={
            <Button variant="primary" size="sm" onClick={() => router.push('/my-tasks')}>
              Go to My Tasks
            </Button>
          }
        />
      ) : (
        <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
          <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain [&_table]:!table-fixed [&_table]:!w-full [&_thead]:sticky [&_thead]:top-0 [&_thead]:z-[2] [&_thead_th]:bg-white">
            <Table
              columns={sortableColumns}
              data={visible}
              keyField="id"
              variant="modernEmbedded"
              className="table-fixed w-full"
              onRowClick={(row) => router.push(`/tasks/${row.id}`)}
              getRowClassName={() => 'hover:bg-canvas/60'}
            />
          </div>
          <div className="flex shrink-0 items-center justify-between gap-3 border-t border-line px-1 pt-3">
            <p className="text-xs text-ink-2">
              Showing <span className="font-semibold text-ink">{showing}</span>
              {total > showing ? (
                <>
                  {' '}
                  of <span className="font-semibold text-ink">{total}</span>
                </>
              ) : null}{' '}
              task{showing !== 1 ? 's' : ''}
            </p>
            <button
              type="button"
              onClick={() => router.push('/my-tasks')}
              className="inline-flex items-center gap-1 text-xs font-semibold text-accent hover:text-accent"
            >
              Open My Tasks
              <ChevronRight className="h-3.5 w-3.5" aria-hidden />
            </button>
          </div>
        </div>
      )}
    </Card>
  )
}
