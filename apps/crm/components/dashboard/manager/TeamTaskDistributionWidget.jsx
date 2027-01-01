'use client'

import { useState, useMemo } from 'react'
import Link from 'next/link'
import { Table2 } from 'lucide-react'
import {
  DashboardInsightShell,
  SegmentedControl,
  Table,
  Badge,
  EmptyState,
  TableCellText,
  TableCellCreated,
  TableCellOwner,
  TableCellTaskStatus,
  ChartSkeleton,
} from '@webfudge/ui'
import { GradientStackedBarChart } from '@webfudge/ui'

const TERMINAL = new Set(['COMPLETED', 'CANCELLED'])
const TABLE_LIMIT = 50

const BUCKET_BADGE = {
  overdue: { variant: 'danger', label: 'Overdue' },
  pending: { variant: 'pending', label: 'Pending' },
  completed: { variant: 'completed', label: 'Completed' },
}

const BUCKET_SORT = { overdue: 0, pending: 1, completed: 2 }

function assigneeId(record) {
  const a = record?.assignedTo ?? record?.assignee
  if (a == null) return null
  if (typeof a === 'object') return a.id ?? a.documentId
  return a
}

function assigneeRecord(record) {
  const a = record?.assignedTo ?? record?.assignee
  return typeof a === 'object' ? a : null
}

function taskBucket(task) {
  const st = String(task?.status ?? '').toUpperCase()
  if (st === 'COMPLETED') return 'completed'
  if (TERMINAL.has(st)) return 'completed'
  const due = task?.scheduledDate || task?.dueDate
  if (due && new Date(due).getTime() < new Date().setHours(0, 0, 0, 0)) return 'overdue'
  return 'pending'
}

function taskHref(task) {
  const lc = task?.leadCompany
  if (lc && (lc.id != null || lc.documentId != null)) {
    return `/sales/lead-companies/${lc.id ?? lc.documentId}`
  }
  return '/clients/tasks'
}

function BucketBadge({ bucket }) {
  const cfg = BUCKET_BADGE[bucket] || BUCKET_BADGE.pending
  return (
    <Badge variant={cfg.variant} className="whitespace-nowrap text-[10px] font-semibold">
      {cfg.label}
    </Badge>
  )
}

function TaskDistributionChart({ data }) {
  return (
    <GradientStackedBarChart
      data={data}
      height={240}
      showSummary={false}
      emptyMessage="Assign tasks to see distribution."
    />
  )
}

function TaskDistributionTable({ rows }) {
  if (!rows.length) {
    return (
      <EmptyState
        icon={Table2}
        title="No team tasks"
        description="Tasks assigned to team members will appear here."
        className="py-10"
      />
    )
  }

  const columns = [
    {
      key: 'name',
      label: 'Task',
      width: 220,
      render: (_, row) => (
        <Link
          href={row.href}
          className="line-clamp-2 text-sm font-semibold text-ink hover:text-accent"
          onClick={(e) => e.stopPropagation()}
        >
          {row.name}
        </Link>
      ),
    },
    {
      key: 'assignee',
      label: 'Assignee',
      width: 140,
      render: (_, row) =>
        row.assigneeUser ? (
          <TableCellOwner user={row.assigneeUser} />
        ) : (
          <TableCellText value={row.assigneeLabel} />
        ),
    },
    {
      key: 'bucket',
      label: 'Workload',
      width: 110,
      render: (_, row) => <BucketBadge bucket={row.bucket} />,
    },
    {
      key: 'status',
      label: 'Status',
      width: 120,
      render: (_, row) => <TableCellTaskStatus status={row.status} compact />,
    },
    {
      key: 'due',
      label: 'Due',
      width: 120,
      render: (_, row) => <TableCellCreated dateString={row.due} dateMode="calendar" />,
    },
  ]

  return (
    <div className="overflow-hidden rounded-xl border border-line">
      <Table
        columns={columns}
        data={rows}
        variant="modernEmbedded"
        className="text-sm"
        keyField="id"
      />
      {rows.length >= TABLE_LIMIT ? (
        <p className="border-t border-line bg-canvas/80 px-4 py-2 text-center text-xs text-ink-2">
          Showing first {TABLE_LIMIT} tasks.{' '}
          <Link href="/clients/tasks" className="font-semibold text-accent hover:text-accent">
            View all tasks
          </Link>
        </p>
      ) : null}
    </div>
  )
}

export default function TeamTaskDistributionWidget({ data, className = '' }) {
  const loading = !data
  const [activeTab, setActiveTab] = useState('graph')

  const { taskDistribution, tableRows } = useMemo(() => {
    const nameById = data?.nameById || new Map()
    const label = (id) => nameById.get(String(id)) || `Member ${id}`

    const byMember = new Map()
    const rows = []

    for (const task of data?.tasks || []) {
      const id = assigneeId(task)
      const bucket = taskBucket(task)
      const assigneeUser = assigneeRecord(task)

      rows.push({
        id: task.id ?? task.documentId ?? `${task.name}-${task.createdAt}`,
        name: (task.name || '').trim() || `Task #${task.id ?? '—'}`,
        assigneeLabel: id != null ? label(id) : 'Unassigned',
        assigneeUser,
        status: task.status,
        due: task.scheduledDate || task.dueDate,
        bucket,
        href: taskHref(task),
      })

      if (id == null) continue
      const key = String(id)
      if (!byMember.has(key)) {
        byMember.set(key, { name: label(key), overdue: 0, pending: 0, completed: 0 })
      }
      byMember.get(key)[bucket] += 1
    }

    rows.sort((a, b) => {
      const bd = (BUCKET_SORT[a.bucket] ?? 9) - (BUCKET_SORT[b.bucket] ?? 9)
      if (bd !== 0) return bd
      const ad = a.due ? new Date(a.due).getTime() : Infinity
      const bd2 = b.due ? new Date(b.due).getTime() : Infinity
      return ad - bd2
    })

    return {
      taskDistribution: [...byMember.values()].slice(0, 8),
      tableRows: rows.slice(0, TABLE_LIMIT),
    }
  }, [data])

  return (
    <DashboardInsightShell
      title="Task distribution"
      subtitle="Overdue, pending, and completed by assignee"
      viewAllHref="/clients/tasks"
      viewAllLabel="View all tasks"
      className={className}
    >
      <div className="mb-4">
        <SegmentedControl
          options={[
            { value: 'graph', label: 'Graph' },
            { value: 'table', label: 'Tasks table' },
          ]}
          value={activeTab}
          onChange={setActiveTab}
        />
      </div>

      {loading ? (
        <ChartSkeleton className="h-72" />
      ) : activeTab === 'graph' ? (
        <TaskDistributionChart data={taskDistribution} />
      ) : (
        <div className="max-h-[26rem] overflow-y-auto">
          <TaskDistributionTable rows={tableRows} />
        </div>
      )}
    </DashboardInsightShell>
  )
}
