'use client';

import {
  ChartSkeleton,
  KPICardsRowSkeleton,
  ListSkeleton,
  Skeleton,
  TableSkeleton,
  WidgetCardSkeleton,
} from '@webfudge/ui';

/** Outline of the dashboard. `rowClassName` is the height the page gives My Tasks and Upcoming Deadlines. */
export default function DashboardPageSkeleton({ rowClassName = '' }) {
  return (
    <div className="space-y-4" aria-busy="true" aria-label="Loading dashboard">
      <KPICardsRowSkeleton count={4} />

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-5 lg:items-stretch">
        <div className={`lg:col-span-3 ${rowClassName}`}>
          <TableSkeleton card rows={9} columns={5} label="Loading tasks" className="h-full" />
        </div>
        <div className={`lg:col-span-2 ${rowClassName}`}>
          {/* Three deadlines over a month calendar, like the card that replaces it */}
          <WidgetCardSkeleton className="h-full">
            <ListSkeleton rows={3} label="Loading deadlines" />
            <div className="mt-4 flex min-h-0 flex-1 flex-col border-t border-line pt-4">
              <Skeleton className="h-3 w-24" />
              <div className="mt-4 grid flex-1 grid-cols-7 place-items-center gap-1">
                {Array.from({ length: 35 }, (_, i) => (
                  <Skeleton key={i} className="h-6 w-6" />
                ))}
              </div>
            </div>
          </WidgetCardSkeleton>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <WidgetCardSkeleton>
          <ChartSkeleton className="h-80" />
        </WidgetCardSkeleton>
        <WidgetCardSkeleton>
          <ListSkeleton rows={5} />
        </WidgetCardSkeleton>
        <WidgetCardSkeleton>
          <ListSkeleton rows={5} />
        </WidgetCardSkeleton>
      </div>
    </div>
  );
}
