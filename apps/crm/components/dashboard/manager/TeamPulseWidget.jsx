'use client'

import { DashboardInsightShell, SegmentedGauge, StatTile, ChartSkeleton } from '@webfudge/ui'

const TERMINAL = new Set(['COMPLETED', 'CANCELLED'])

function summarize({ tasks = [], meetings = [], team }) {
  const startOfToday = new Date().setHours(0, 0, 0, 0)
  const endOfToday = new Date().setHours(23, 59, 59, 999)
  const open = tasks.filter((t) => t?.status && !TERMINAL.has(String(t.status).toUpperCase()))
  const overdue = open.filter((t) => {
    const due = t.scheduledDate || t.dueDate
    return due && new Date(due).getTime() < startOfToday
  }).length
  const meetingsToday = meetings.filter((m) => {
    const at = m?.startTime ? new Date(m.startTime).getTime() : NaN
    return m?.status === 'scheduled' && at >= startOfToday && at <= endOfToday
  }).length
  return {
    open: open.length,
    overdue,
    meetingsToday,
    members: team?.members?.length ?? 0,
    onTrack: open.length ? ((open.length - overdue) / open.length) * 100 : 100,
  }
}

/** The team at a glance: share of open tasks that are not overdue, plus four counts. */
export default function TeamPulseWidget({ data, className = '' }) {
  const s = data ? summarize(data) : null

  return (
    <DashboardInsightShell
      title="Team pulse"
      subtitle="Open tasks that are still on time"
      viewAllHref="/clients/tasks"
      viewAllLabel="View all tasks"
      className={className}
    >
      {!s ? (
        <ChartSkeleton className="h-72" />
      ) : (
        <>
          <SegmentedGauge value={s.onTrack} label="On track" />
          <div className="mt-6 grid grid-cols-2 gap-3">
            <StatTile label="Open tasks" value={String(s.open)} />
            <StatTile
              label="Overdue"
              value={String(s.overdue)}
              pill={s.overdue ? `${100 - Math.round(s.onTrack)}%` : null}
              pillTone="accent"
            />
            <StatTile label="Meetings today" value={String(s.meetingsToday)} />
            <StatTile label="Active members" value={String(s.members)} />
          </div>
        </>
      )}
    </DashboardInsightShell>
  )
}
