'use client';

import { useRouter } from 'next/navigation';
import { Button, EmptyState } from '@webfudge/ui';
import { FolderOpen } from 'lucide-react';
import { DashboardInsightShell, InsightCountBadge, DashboardProgressRow } from '@webfudge/ui';

export default function ProjectsOverviewWidget({
  projects = [],
  canViewProjects = true,
  className = '',
}) {
  const router = useRouter();
  const items = (projects || []).slice(0, 5);
  const total = projects?.length ?? 0;

  return (
    <DashboardInsightShell
      className={className}
      title="Projects Overview"
      badge={
        items.length > 0 ? (
          <InsightCountBadge tone="violet">
            {items.length}
            {total > items.length ? `/${total}` : ''}
          </InsightCountBadge>
        ) : null
      }
      subtitle="Top projects by activity"
      action={
        canViewProjects ? (
          <Button
            variant="ghost"
            size="sm"
            onClick={() => router.push('/projects')}
            className="!h-7 !px-2 text-[11px] font-semibold text-accent hover:text-accent"
          >
            View all
          </Button>
        ) : null
      }
      panelClassName="divide-y divide-line"
    >
      {items.length === 0 ? (
        <EmptyState
          icon={FolderOpen}
          title="No projects yet"
          description="Your projects will appear here."
          className="py-5"
        />
      ) : (
        items.map((project, index) => (
          <button
            key={project.id}
            type="button"
            onClick={() => router.push(`/projects/${project.slug || project.id}`)}
            className="block w-full py-3 text-left first:pt-0 last:pb-0"
          >
            <DashboardProgressRow
              label={project.name}
              meta={project.status ? String(project.status).replace(/_/g, ' ').toLowerCase() : undefined}
              pill={(project.progress ?? 0) > 0 ? `${Math.round(project.progress)}% done` : 'Not started'}
              highlight={index === 0 && (project.progress ?? 0) > 0}
              percent={project.progress ?? 0}
              avatarFallback={(project.icon || project.name?.charAt(0) || 'P').toUpperCase()}

            />
          </button>
        ))
      )}
    </DashboardInsightShell>
  );
}
