'use client';

import { EmptyState } from '@webfudge/ui';
import { CheckSquare } from 'lucide-react';
import { DashboardInsightShell, CHART } from '@webfudge/ui';
import TaskActivityAreaChart from './TaskActivityAreaChart';

const SEGMENTS = [
  { key: 'todo', label: 'To Do', color: CHART.accent, pill: 'bg-accent-soft text-accent' },
  { key: 'inProgress', label: 'In Progress', color: CHART.skyInk, pill: 'bg-sky-soft text-sky-ink' },
  { key: 'done', label: 'Completed', color: CHART.sageInk, pill: 'bg-sage text-sage-ink' },
  { key: 'overdue', label: 'Overdue', color: CHART.roseInk, pill: 'bg-rose-soft text-rose-ink' },
];

const RADIUS = 34;
const STROKE = 9;
const CIRCUMFERENCE = 2 * Math.PI * RADIUS;
const DONUT_SIZE = 112;

function TaskDonutChart({ stats }) {
  const values = {
    todo: stats.todo || 0,
    inProgress: stats.inProgress || 0,
    done: stats.done || 0,
    overdue: stats.overdue || 0,
  };
  const total = Object.values(values).reduce((sum, n) => sum + n, 0);

  let offset = 0;
  const arcs = SEGMENTS.map((seg) => {
    const value = values[seg.key] || 0;
    const length = total > 0 ? (value / total) * CIRCUMFERENCE : 0;
    const arc = {
      ...seg,
      value,
      percent: total > 0 ? Math.round((value / total) * 100) : 0,
      strokeDasharray: `${length} ${CIRCUMFERENCE - length}`,
      strokeDashoffset: -offset,
    };
    offset += length;
    return arc;
  });

  return (
    <div className="flex items-center gap-6">
      <div className="relative shrink-0" style={{ width: DONUT_SIZE, height: DONUT_SIZE }}>
        <svg width={DONUT_SIZE} height={DONUT_SIZE} viewBox="0 0 120 120" className="block" aria-hidden>
          <circle cx="60" cy="60" r={RADIUS} fill="none" stroke={CHART.canvas2} strokeWidth={STROKE} />
          {arcs.map((arc) =>
            arc.value > 0 ? (
              <circle
                key={arc.key}
                cx="60"
                cy="60"
                r={RADIUS}
                fill="none"
                stroke={arc.color}
                strokeWidth={STROKE}
                strokeDasharray={arc.strokeDasharray}
                strokeDashoffset={arc.strokeDashoffset}
                transform="rotate(-90 60 60)"
              />
            ) : null
          )}
        </svg>
        <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center">
          <span className="text-3xl font-semibold tabular-nums leading-none text-ink">{total}</span>
          <span className="mt-1 text-xs text-ink-3">tasks</span>
        </div>
      </div>

      <ul className="min-w-0 flex-1 divide-y divide-line">
        {arcs.map((arc) => (
          <li key={arc.key} className="flex items-center justify-between gap-2 py-2 text-sm first:pt-0 last:pb-0">
            <span className="flex min-w-0 items-center gap-2">
              <span className="h-2 w-2 shrink-0 rounded-full" style={{ backgroundColor: arc.color }} aria-hidden />
              <span className="truncate text-ink-2">{arc.label}</span>
            </span>
            <span className="shrink-0 tabular-nums">
              <span className="font-semibold text-ink">{arc.value}</span>
              <span className="ml-2 text-xs text-ink-3">{arc.percent}%</span>
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}

export default function TaskOverviewWidget({ stats, tasks = [], className = '' }) {
  const total =
    (stats?.todo || 0) + (stats?.inProgress || 0) + (stats?.done || 0) + (stats?.overdue || 0);

  return (
    <DashboardInsightShell
      className={className}
      title="Task Overview"
      subtitle="Status breakdown and weekly activity"
      viewAllHref="/my-tasks"
    >
      {total === 0 ? (
        <EmptyState
          icon={CheckSquare}
          title="No tasks yet"
          description="Breakdown appears when you have tasks."
          className="py-5"
        />
      ) : (
        <div className="flex flex-col gap-6">
          <TaskDonutChart stats={stats} />
          <TaskActivityAreaChart tasks={tasks} days={7} />
        </div>
      )}
    </DashboardInsightShell>
  );
}
