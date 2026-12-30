'use client';

import { clsx } from 'clsx';
import { useMemo, useState } from 'react';
import Link from 'next/link';
import { Activity, ExternalLink } from 'lucide-react';
import { EmptyState } from '../EmptyState';
import { ListSkeleton } from '../../feedback';

function formatWhen(iso) {
  if (!iso) return '';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  const now = Date.now();
  const diffMs = now - date.getTime();
  const diffMin = Math.floor(diffMs / 60000);
  const diffHour = Math.floor(diffMin / 60);
  const diffDay = Math.floor(diffHour / 24);
  if (diffMin < 1) return 'Just now';
  if (diffMin < 60) return `${diffMin}m ago`;
  if (diffHour < 24) return `${diffHour}h ago`;
  if (diffDay < 7) return `${diffDay}d ago`;
  return date.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
}

const FILTERS = [
  { key: 'all', label: 'All' },
  { key: 'notes', label: 'Notes', actions: ['comment'] },
  { key: 'calls', label: 'Calls', actions: ['call'] },
  { key: 'emails', label: 'Emails', actions: ['email'] },
  { key: 'changes', label: 'Changes', actions: ['create', 'update', 'delete'] },
];
const SYSTEM_ACTIONS = new Set(['create', 'update', 'delete']);
const actionOf = (row) => (row.action || 'update').toString().toLowerCase();

function dayLabel(iso) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return 'Earlier';
  const start = (x) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const diff = Math.round((start(new Date()) - start(d)) / 86400000);
  if (diff === 0) return 'Today';
  if (diff === 1) return 'Yesterday';
  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
}

function actorLabel(actor) {
  if (!actor || typeof actor !== 'object') return null;
  const u = actor.username?.trim();
  const e = actor.email?.trim();
  if (u && u.length) return u;
  if (e && e.length) return e;
  return actor.id != null ? `User ${actor.id}` : null;
}

/** Badge styles aligned with CRM reference: CREATE green, COMMENT blue, UPDATE neutral/sky, DELETE red */
function actionStyles(action) {
  const a = (action || 'update').toString().toLowerCase();
  if (a === 'create') return 'bg-emerald-50 text-emerald-800 ring-emerald-200/80';
  if (a === 'delete') return 'bg-red-50 text-red-800 ring-red-200/80';
  if (a === 'comment') return 'bg-blue-50 text-blue-800 ring-blue-200/80';
  if (a === 'email') return 'bg-violet-50 text-violet-800 ring-violet-200/80';
  if (a === 'call') return 'bg-sky-50 text-sky-800 ring-sky-200/80';
  return 'bg-slate-100 text-slate-800 ring-slate-200/90';
}

/** Normalize Strapi meta (object or occasional JSON string). */
function parseMeta(meta) {
  if (meta == null) return null;
  if (typeof meta === 'string') {
    try {
      return JSON.parse(meta);
    } catch {
      return null;
    }
  }
  return typeof meta === 'object' ? meta : null;
}

function actionLabel(action) {
  const a = (action || 'update').toString().toLowerCase();
  return a.toUpperCase();
}

/**
 * Vertical CRM-style activity timeline (orange spine + typed badges + optional field diff blocks).
 *
 * @param {{
 *   items: object[],
 *   loading?: boolean,
 *   error?: string | null,
 *   className?: string,
 *   entityHrefForRow?: (row: object) => string | null,
 *   onItemClick?: (row: object) => void,
 *   selectedItemId?: string | number | null,
 * }} props
 */
export function ActivitiesTimeline({
  items,
  loading,
  error,
  className = '',
  entityHrefForRow,
  onItemClick,
  selectedItemId = null,
  filters = false,
  groupByDay = false,
  collapseAfter = 0,
}) {
  const [filter, setFilter] = useState('all');
  const [showSystem, setShowSystem] = useState(true);
  const [expanded, setExpanded] = useState(false);

  const counts = useMemo(() => {
    const c = { all: items?.length || 0 };
    for (const f of FILTERS.slice(1)) c[f.key] = (items || []).filter((r) => f.actions.includes(actionOf(r))).length;
    return c;
  }, [items]);

  const visibleItems = useMemo(() => {
    let list = items || [];
    if (filters) {
      const active = FILTERS.find((f) => f.key === filter);
      if (active?.actions) list = list.filter((r) => active.actions.includes(actionOf(r)));
      if (!showSystem) list = list.filter((r) => !SYSTEM_ACTIONS.has(actionOf(r)));
    }
    return list;
  }, [items, filters, filter, showSystem]);

  const shownItems = collapseAfter > 0 && !expanded ? visibleItems.slice(0, collapseAfter) : visibleItems;

  if (loading) {
    return (
      <ListSkeleton rows={5} className="p-4" label="Loading activities" />
    );
  }

  if (error) {
    return (
      <div
        className={`rounded-xl border border-red-200 bg-red-50/80 px-4 py-4 text-sm text-red-800 ${className}`.trim()}
        role="alert"
      >
        {error}
      </div>
    );
  }

  if (!items?.length) {
    return (
      <EmptyState
        icon={Activity}
        title="No activities yet"
        description="Edits and other changes to this record will show up here."
      />
    );
  }

  const filterBar = filters ? (
    <div className="mb-4 flex flex-wrap items-center gap-2">
      <div className="flex flex-wrap items-center gap-1.5" role="tablist" aria-label="Filter activity">
        {FILTERS.map((f) => (
          <button
            key={f.key}
            type="button"
            role="tab"
            aria-selected={filter === f.key}
            onClick={() => setFilter(f.key)}
            className={clsx(
              'rounded-full px-3 py-1 text-xs font-medium transition-colors',
              filter === f.key ? 'bg-accent text-white' : 'bg-canvas text-ink-2 hover:text-ink'
            )}
          >
            {f.label} <span className="tabular-nums opacity-80">{counts[f.key]}</span>
          </button>
        ))}
      </div>
      <label className="ml-auto inline-flex cursor-pointer items-center gap-2 text-xs text-ink-2">
        <input type="checkbox" checked={showSystem} onChange={(e) => setShowSystem(e.target.checked)} />
        Show system changes
      </label>
    </div>
  ) : null;

  if (filters && !visibleItems.length) {
    return (
      <div className={className}>
        {filterBar}
        <EmptyState icon={Activity} title="Nothing matches this filter" description="Try another filter or show system changes." />
      </div>
    );
  }

  const items_ = shownItems;
  let lastDay = null;
  return (
    <div className={filters || collapseAfter ? className : undefined}>
    {filterBar}
    <ul className={`relative pl-2 ${filters || collapseAfter ? '' : className}`.trim()} aria-label="Activity timeline">
      <div
        className="absolute left-[15px] top-2 bottom-2 w-px bg-orange-400"
        aria-hidden
      />
      {items_.map((row, i) => {
        const day = groupByDay ? dayLabel(row.createdAt) : null;
        const showDay = groupByDay && day !== lastDay;
        lastDay = day;
        const who = actorLabel(row.actor);
        const when = formatWhen(row.createdAt);
        const summary = row.summary || 'Activity';
        const act = (row.action || 'update').toString();
        const meta = parseMeta(row.meta);
        const changes = Array.isArray(meta?.changes) ? meta.changes : [];
        const isSelected =
          selectedItemId != null && row.id != null && String(row.id) === String(selectedItemId);
        const entryBody = (
          <>
            <div className="flex flex-wrap items-center gap-2">
              <span
                className={`inline-flex rounded-md px-2 py-0.5 text-[11px] font-semibold uppercase tracking-wide ring-1 ${actionStyles(act)}`}
              >
                {actionLabel(act)}
              </span>
              {when ? (
                <span className="text-xs font-medium text-gray-400 tabular-nums">{when}</span>
              ) : null}
            </div>
            <p className="mt-2 text-sm font-semibold leading-snug text-gray-900">{summary}</p>
            {typeof entityHrefForRow === 'function'
              ? (() => {
                  const href = entityHrefForRow(row);
                  if (!href) return null;
                  return (
                    <p className="mt-1.5">
                      <Link
                        href={href}
                        className="inline-flex items-center gap-1 text-xs font-medium text-brand-primary hover:underline"
                        onClick={(e) => e.stopPropagation()}
                      >
                        Open record
                        <ExternalLink className="h-3 w-3 opacity-70" aria-hidden />
                      </Link>
                    </p>
                  );
                })()
              : null}
            {changes.length > 0 ? (
              <ul
                className="mt-3 space-y-2.5 rounded-xl border border-gray-100 bg-gray-50/95 px-3 py-3 ring-1 ring-gray-100/80"
                aria-label="Field changes"
              >
                {changes.map((c) => (
                  <li key={c.key} className="text-xs">
                    <div className="font-medium text-gray-500">{c.label}</div>
                    <div className="mt-1.5 flex flex-wrap items-baseline gap-x-2 gap-y-1">
                      <span className="max-w-full break-words rounded-lg bg-white px-2 py-1 text-gray-600 shadow-sm ring-1 ring-gray-200/70">
                        {c.before}
                      </span>
                      <span className="shrink-0 font-medium text-gray-400" aria-hidden>
                        →
                      </span>
                      <span className="max-w-full break-words rounded-lg bg-emerald-50 px-2 py-1 font-medium text-emerald-900 shadow-sm ring-1 ring-emerald-200/70">
                        {c.after}
                      </span>
                    </div>
                  </li>
                ))}
              </ul>
            ) : null}
            {who ? <p className="mt-2 text-xs text-gray-500">By {who}</p> : null}
          </>
        );
        return (
          <li key={row.id ?? `a-${i}`} className="relative pb-8 last:pb-0">
            {showDay ? <p className="mb-3 ml-7 text-xs font-semibold uppercase tracking-wide text-ink-3">{day}</p> : null}
            <div className="relative flex gap-4">
            <div
              className="relative z-[1] mt-1.5 h-3 w-3 shrink-0 rounded-full bg-orange-500 shadow-sm ring-4 ring-white"
              aria-hidden
            />
            {typeof onItemClick === 'function' ? (
              <button
                type="button"
                className={clsx(
                  'min-w-0 flex-1 rounded-xl pt-0.5 text-left outline-none transition-colors focus-visible:ring-2 focus-visible:ring-orange-400 focus-visible:ring-offset-2',
                  'hover:bg-gray-50/95',
                  isSelected && 'bg-orange-50/90 ring-1 ring-orange-200/90'
                )}
                onClick={() => onItemClick(row)}
              >
                {entryBody}
              </button>
            ) : (
              <div
                className={clsx(
                  'min-w-0 flex-1 pt-0.5',
                  isSelected && 'rounded-xl bg-orange-50/90 ring-1 ring-orange-200/90'
                )}
              >
                {entryBody}
              </div>
            )}
            </div>
          </li>
        );
      })}
    </ul>
    {collapseAfter > 0 && visibleItems.length > collapseAfter ? (
      <button
        type="button"
        onClick={() => setExpanded((v) => !v)}
        className="mt-3 text-xs font-medium text-accent hover:underline"
      >
        {expanded ? 'Show fewer' : `Show ${visibleItems.length - collapseAfter} older`}
      </button>
    ) : null}
    </div>
  );
}
