'use client';

import { CheckSquare } from 'lucide-react';
import { DashboardInsightShell, EmptyState } from '@webfudge/ui';
import TaskActivityAreaChart from './TaskActivityAreaChart';

const DAYS = 7;

/** Tasks created and completed per day. The status counts are already in the KPI row above it. */
export default function TaskOverviewWidget({ tasks = [], className = '' }) {
  return (
    <DashboardInsightShell
      className={`flex flex-col ${className}`}
      panelClassName="flex flex-1 flex-col"
      title="Task Overview"
      subtitle={`Created and completed, last ${DAYS} days`}
      viewAllHref="/my-tasks"
    >
      {tasks.length === 0 ? (
        <EmptyState
          icon={CheckSquare}
          title="No tasks yet"
          description="Activity appears when you have tasks."
          className="py-5"
        />
      ) : (
        <TaskActivityAreaChart tasks={tasks} days={DAYS} className="relative min-h-[21rem] flex-1" />
      )}
    </DashboardInsightShell>
  );
}
