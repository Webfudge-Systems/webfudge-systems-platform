'use client';

import { useMemo } from 'react';
import { HatchedBarChart } from '@webfudge/ui';
import { buildTaskActivitySeries } from './taskActivitySeries';

/** Created + done counts per day as a hatched bar chart (real data only). */
export default function TaskActivityAreaChart({ tasks = [], days = 7, className = '' }) {
  const { points } = useMemo(() => buildTaskActivitySeries(tasks, days), [tasks, days]);
  const hasActivity = points.some((p) => p.total > 0);

  const data = points.map((p) => ({
    name: p.label,
    value: p.total,
    tip: `${p.created} created · ${p.completed} done`,
  }));

  return (
    <div className={className}>
      <p className="mb-1 text-xs font-medium text-ink-2">Activity, last {days} days</p>
      {hasActivity ? (
        <HatchedBarChart data={data} height={180} />
      ) : (
        <p className="rounded-ctl bg-canvas px-3 py-6 text-center text-xs text-ink-3">
          No task activity in the last {days} days.
        </p>
      )}
    </div>
  );
}
