'use client';

import {
  KPICardsRowSkeleton,
  TableSkeleton,
  WidgetCardSkeleton,
} from '@webfudge/ui';

export default function DashboardPageSkeleton() {
  return (
    <div className="space-y-4" aria-busy="true" aria-label="Loading dashboard">
      <KPICardsRowSkeleton count={4} />

      <div className="grid h-[min(680px,72vh)] min-h-[600px] grid-cols-1 gap-6 lg:grid-cols-5 lg:items-stretch">
        <div className="lg:col-span-3">
          <TableSkeleton card rows={9} columns={5} label="Loading tasks" className="h-full" />
        </div>
        <div className="lg:col-span-2">
          <WidgetCardSkeleton minHeight="h-full" />
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <WidgetCardSkeleton minHeight="min-h-[200px]" />
        <WidgetCardSkeleton minHeight="min-h-[200px]" />
        <WidgetCardSkeleton minHeight="min-h-[200px]" />
      </div>
    </div>
  );
}
