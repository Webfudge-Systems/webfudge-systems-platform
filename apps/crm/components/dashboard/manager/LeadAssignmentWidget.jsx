'use client'

import { PieChart } from 'lucide-react'
import { DashboardInsightShell, ShareColumns, EmptyState, ChartSkeleton } from '@webfudge/ui'

const NAMED_COLUMNS = 4

function assigneeId(lead) {
  const a = lead?.assignedTo
  if (a == null) return null
  return typeof a === 'object' ? (a.id ?? a.documentId) : a
}

function shortName(name) {
  return String(name).split('@')[0].split(/\s+/)[0]
}

/** Top owners as columns; the rest fold into "Others", leads without an owner show as "No owner". */
function toColumns({ leads = [], nameById = new Map() }) {
  const counts = new Map()
  let unassigned = 0
  for (const lead of leads) {
    const id = assigneeId(lead)
    if (id == null) unassigned += 1
    else counts.set(String(id), (counts.get(String(id)) || 0) + 1)
  }
  const ranked = [...counts.entries()].sort((a, b) => b[1] - a[1])
  const items = ranked.slice(0, NAMED_COLUMNS).map(([id, value]) => ({
    key: id,
    label: shortName(nameById.get(id) || `Member ${id}`),
    value,
  }))
  const others = ranked.slice(NAMED_COLUMNS).reduce((sum, [, value]) => sum + value, 0)
  if (others) items.push({ key: 'others', label: 'Others', value: others })
  if (unassigned) items.push({ key: 'unassigned', label: 'No owner', value: unassigned })
  return items
}

export default function LeadAssignmentWidget({ data, className = '' }) {
  const items = data ? toColumns(data) : []
  const total = data?.leads?.length ?? 0

  return (
    <DashboardInsightShell
      title="Lead assignment"
      subtitle="Share of leads per owner"
      viewAllHref="/sales/lead-companies"
      viewAllLabel="View all leads"
      className={className}
    >
      {!data ? (
        <ChartSkeleton className="h-56" />
      ) : items.length === 0 ? (
        <EmptyState
          icon={PieChart}
          title="No assignments yet"
          description="Assign lead companies to team members to see distribution."
          className="py-10"
        />
      ) : (
        <>
          <p className="text-[32px] font-semibold leading-tight tracking-[-0.03em] tabular-nums text-ink">
            {total.toLocaleString('en-IN')}
            <span className="ml-2 text-sm font-normal tracking-normal text-ink-3">leads</span>
          </p>
          <ShareColumns items={items} className="mt-5" />
        </>
      )}
    </DashboardInsightShell>
  )
}
