'use client';

import { clsx } from 'clsx';
import { useMemo, useState } from 'react';
import Link from 'next/link';
import { Activity, ExternalLink, Mail, MessageSquare, Pencil, Phone, Plus, X } from 'lucide-react';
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

/** One icon and tone per kind of activity. `rich` kinds are things a person did (bigger icon); the rest are quiet system rows. */
const KINDS = {
  comment: { icon: MessageSquare, tone: 'bg-sky-soft text-sky-ink', rich: true },
  email: { icon: Mail, tone: 'bg-accent-soft text-accent', rich: true },
  call: { icon: Phone, tone: 'bg-sage text-sage-ink', rich: true },
  create: { icon: Plus, tone: 'bg-canvas text-ink-2' },
  update: { icon: Pencil, tone: 'bg-canvas text-ink-2' },
  delete: { icon: X, tone: 'bg-rose-soft text-rose-ink' },
};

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

/**
 * Activity timeline: icon per kind on a quiet spine, comment bubbles, compact field changes, day groups.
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
    <ul className={`relative ${filters || collapseAfter ? '' : className}`.trim()} aria-label="Activity timeline">
      <div className="absolute bottom-3 left-[15px] top-3 w-px bg-line" aria-hidden />
      {items_.map((row, i) => {
        const day = groupByDay ? dayLabel(row.createdAt) : null;
        const showDay = groupByDay && day !== lastDay;
        lastDay = day;
        const who = actorLabel(row.actor);
        const when = formatWhen(row.createdAt);
        const summary = row.summary || 'Activity';
        const act = actionOf(row);
        const kind = KINDS[act] || KINDS.update;
        const Icon = kind.icon;
        const meta = parseMeta(row.meta);
        const changes = Array.isArray(meta?.changes) ? meta.changes : [];
        const comment = typeof meta?.comment === 'string' ? meta.comment.trim() : '';
        const rich = Boolean(kind.rich);
        const isSelected =
          selectedItemId != null && row.id != null && String(row.id) === String(selectedItemId);
        const href = typeof entityHrefForRow === 'function' ? entityHrefForRow(row) : null;
        const body = (
          <div className="min-w-0 flex-1 pt-0.5">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm">
              {who ? (
                <span
                  className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-accent-soft text-[10px] font-semibold uppercase text-accent"
                  aria-hidden
                >
                  {who.charAt(0)}
                </span>
              ) : null}
              <span className={clsx('min-w-0 break-words', rich ? 'font-medium text-ink' : 'text-ink-2')}>{summary}</span>
              {when ? <span className="shrink-0 text-xs tabular-nums text-ink-3">· {when}</span> : null}
              {href ? (
                <Link
                  href={href}
                  className="inline-flex shrink-0 items-center gap-1 text-xs font-medium text-accent hover:underline"
                  onClick={(e) => e.stopPropagation()}
                >
                  Open
                  <ExternalLink className="h-3 w-3 opacity-70" aria-hidden />
                </Link>
              ) : null}
            </div>
            {comment ? (
              <div className="mt-2 whitespace-pre-wrap break-words rounded-card bg-white px-4 py-3 text-sm text-ink shadow-card ring-1 ring-line">
                {comment}
              </div>
            ) : null}
            {changes.length > 0 ? (
              <ul className="mt-2 space-y-1.5 rounded-card bg-canvas px-3.5 py-3" aria-label="Field changes">
                {changes.map((c) => (
                  <li key={c.key} className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs">
                    <span className="font-medium text-ink-2">{c.label}</span>
                    <span className="max-w-full break-words rounded-full bg-white px-2 py-0.5 text-ink-2 ring-1 ring-line">{c.before}</span>
                    <span className="text-ink-3" aria-hidden>→</span>
                    <span className="max-w-full break-words rounded-full bg-sage px-2 py-0.5 font-medium text-sage-ink">{c.after}</span>
                  </li>
                ))}
              </ul>
            ) : null}
          </div>
        );
        return (
          <li key={row.id ?? `a-${i}`} className="relative pb-5 last:pb-0">
            {showDay ? <p className="mb-3 ml-11 text-xs font-semibold uppercase tracking-wide text-ink-3">{day}</p> : null}
            <div className="relative flex gap-3">
              <span
                className={clsx(
                  'relative z-[1] flex shrink-0 items-center justify-center rounded-full ring-4 ring-white',
                  rich ? 'h-8 w-8' : 'ml-1 h-6 w-6',
                  kind.tone
                )}
                aria-hidden
              >
                <Icon className={rich ? 'h-4 w-4' : 'h-3.5 w-3.5'} />
              </span>
              {typeof onItemClick === 'function' ? (
                <button
                  type="button"
                  className={clsx(
                    'min-w-0 flex-1 rounded-card px-2 text-left outline-none transition-colors hover:bg-canvas focus-visible:ring-2 focus-visible:ring-accent/25',
                    isSelected && 'bg-accent-soft'
                  )}
                  onClick={() => onItemClick(row)}
                >
                  {body}
                </button>
              ) : (
                <div className={clsx('min-w-0 flex-1', isSelected && 'rounded-card bg-accent-soft px-2')}>{body}</div>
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
