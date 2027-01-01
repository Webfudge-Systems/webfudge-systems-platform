'use client'

import { useState } from 'react'
import {
  DashboardInsightShell,
  PersonRow,
  StackedBar,
  StackedBarLegend,
  EmptyState,
  ListSkeleton,
} from '@webfudge/ui'
import { Users } from 'lucide-react'
import TeamMemberPerformanceModal from './manager/TeamMemberPerformanceModal'

const SERIES = [
  { key: 'openTasks', label: 'Tasks', tone: 'accent' },
  { key: 'openLeads', label: 'Leads', tone: 'ink' },
  { key: 'openDeals', label: 'Deals', tone: 'muted' },
]

export default function TeamPerformanceWidget({ data, className = '' }) {
  const [selectedMember, setSelectedMember] = useState(null)
  const members = data?.team?.members || []
  const max = Math.max(1, ...members.map((m) => m.workloadScore))
  const legend = SERIES.map((s) => ({ ...s, value: data?.team?.totals?.[s.key] ?? 0 }))

  return (
    <>
      <DashboardInsightShell
        title="Team performance"
        subtitle="Open work by person. Click a name for details."
        viewAllHref="/clients/tasks"
        className={className}
      >
        {!data ? (
          <ListSkeleton rows={5} />
        ) : members.length === 0 ? (
          <EmptyState
            icon={Users}
            title="No team workload yet"
            description="Assign leads, deals, or tasks to see team performance."
            className="py-10"
          />
        ) : (
          <>
            <StackedBarLegend items={legend} />
            <ul className="fudge-rows mt-2 divide-y divide-line">
              {members.map((member, i) => (
                <li key={member.id} style={{ '--i': i }}>
                  <PersonRow
                    initials={member.initials}
                    name={member.name}
                    subtitle={`${member.role} · ${member.meta}`}
                    onClick={() => setSelectedMember(member)}
                    trailing={
                      <span className="rounded-pill bg-canvas px-2.5 py-1 text-sm font-semibold tabular-nums text-ink">
                        {member.workloadScore}
                      </span>
                    }
                  >
                    <StackedBar
                      className="mt-2"
                      max={max}
                      segments={SERIES.map((s) => ({ key: s.key, tone: s.tone, value: member[s.key] }))}
                    />
                  </PersonRow>
                </li>
              ))}
            </ul>
          </>
        )}
      </DashboardInsightShell>

      <TeamMemberPerformanceModal
        member={selectedMember}
        isOpen={Boolean(selectedMember)}
        onClose={() => setSelectedMember(null)}
      />
    </>
  )
}
