'use client';

import { useRouter } from 'next/navigation';
import { EmptyState } from '@webfudge/ui';
import { FolderOpen } from 'lucide-react';
import { DashboardInsightShell, DashboardProgressRow } from '@webfudge/ui';

const STATUS_PILL = {
  COMPLETED: { label: 'Completed', cls: 'bg-sage text-sage-ink' },
  ACTIVE: { label: 'Active', cls: 'bg-sky-soft text-sky-ink' },
  IN_PROGRESS: { label: 'In progress', cls: 'bg-sky-soft text-sky-ink' },
  PLANNING: { label: 'Planning', cls: 'bg-sand-soft text-sand-ink' },
  ON_HOLD: { label: 'On hold', cls: 'bg-sand-soft text-sand-ink' },
  CANCELLED: { label: 'Cancelled', cls: 'bg-rose-soft text-rose-ink' },
};

function statusPill(status) {
  const key = String(status || '').toUpperCase().replace(/[\s-]+/g, '_');
  if (STATUS_PILL[key]) return STATUS_PILL[key];
  if (!key) return { label: 'No status', cls: 'bg-canvas text-ink-2' };
  const label = key.replace(/_/g, ' ').toLowerCase();
  return { label: label.charAt(0).toUpperCase() + label.slice(1), cls: 'bg-canvas text-ink-2' };
}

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
      subtitle={total > 0 ? `Top ${items.length} of ${total} by activity` : 'Top projects by activity'}
      viewAllHref={canViewProjects ? '/projects' : undefined}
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
        items.map((project, index) => {
          const pill = statusPill(project.status);
          return (
          <button
            key={project.id}
            type="button"
            onClick={() => router.push(`/projects/${project.slug || project.id}`)}
            className="block w-full py-3.5 text-left first:pt-0 last:pb-0"
          >
            <DashboardProgressRow
              label={project.name}
              meta={(project.progress ?? 0) > 0 ? `${Math.round(project.progress)}% done` : 'Not started'}
              pill={pill.label}
              pillClassName={pill.cls}
              highlight={index === 0 && (project.progress ?? 0) > 0}
              percent={project.progress ?? 0}
              avatarFallback={(project.icon || project.name?.charAt(0) || 'P').toUpperCase()}

            />
          </button>
          );
        })
      )}
    </DashboardInsightShell>
  );
}
