'use client';

import { useState, useRef, useEffect } from 'react';
import {
  toDateInputValue,
  getNextConnectFlagVariant,
  getNextConnectFlagLabel,
} from '@webfudge/ui';
import { Calendar, CalendarCheck, CalendarPlus } from 'lucide-react';

const detailBadgeShell =
 'inline-flex items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-sm font-bold uppercase tracking-widest shadow-card ring-2';

const detailBadgeStyles = {
  today: {
    wrap: 'border border-sand-soft/90 bg-sand-soft text-amber-950 ring-sand-soft/70',
    iconClass: 'text-sand-ink',
    Icon: Calendar,
    title: 'Connect today',
  },
  future: {
    wrap: 'border border-sage/90 bg-sage text-emerald-950 ring-sage/70',
    iconClass: 'text-sage-ink',
    Icon: CalendarCheck,
    titlePrefix: 'Next connect',
  },
  overdue: {
    wrap: 'border border-accent-soft/90 bg-accent-soft text-orange-900 ring-accent-soft/70',
    iconClass: 'text-accent',
    Icon: Calendar,
    titlePrefix: 'Overdue — was',
  },
};

function DetailNextConnectBadge({ date, className = '' }) {
  const variant = getNextConnectFlagVariant(date);
  if (!variant) return null;
  const label = getNextConnectFlagLabel(date);
  const config = detailBadgeStyles[variant];
  const Icon = config.Icon;
  const title =
    variant === 'today'
      ? config.title
      : variant === 'future'
        ? `${config.titlePrefix} ${label}`
        : `${config.titlePrefix} ${label}`;

  return (
    <span
      className={`${detailBadgeShell} ${config.wrap} ${className}`}
      title={title}
    >
      <Icon className={`h-5 w-5 shrink-0 ${config.iconClass}`} strokeWidth={2.25} aria-hidden />
      {label}
    </span>
  );
}

/**
 * Click-to-edit next connect date (lead company detail — company info header).
 */
export function InlineEditableNextConnect({
  date,
  canEdit = true,
  saving = false,
  onSave,
  className = '',
}) {
  const [editing, setEditing] = useState(false);
  const inputRef = useRef(null);

  useEffect(() => {
    if (!editing) return;
    const el = inputRef.current;
    if (!el) return;
    el.focus();
    if (typeof el.showPicker === 'function') {
      try {
        el.showPicker();
      } catch {
        /* unsupported */
      }
    }
  }, [editing]);

  const commit = async (raw) => {
    setEditing(false);
    const next = raw?.trim() || null;
    const current = toDateInputValue(date) || null;
    if (next === current) return;
    await onSave(next);
  };

  const startEdit = () => {
    if (!canEdit || saving) return;
    setEditing(true);
  };

  if (editing) {
    return (
      <input
        ref={inputRef}
        type="date"
        defaultValue={toDateInputValue(date)}
        disabled={saving}
        className={`${detailBadgeShell} border border-accent-soft/90 bg-white text-ink ring-accent-soft/70 focus:border-accent focus:outline-none focus:ring-accent disabled:opacity-50 ${className}`}
        aria-label="Next connect date"
        onChange={(e) => void commit(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Escape') setEditing(false);
        }}
        onBlur={() => setEditing(false)}
      />
    );
  }

  if (!date) {
    if (!canEdit) return null;
    return (
      <button
        type="button"
        onClick={startEdit}
        disabled={saving}
        className={`${detailBadgeShell} border border-dashed border-line bg-canvas text-ink-2 ring-line/70 transition hover:border-accent-soft hover:bg-accent-soft hover:text-orange-800 disabled:opacity-50 ${className}`}
        title="Set next connect date"
      >
        <CalendarPlus className="h-5 w-5 shrink-0 text-ink-2" strokeWidth={2.25} aria-hidden />
        Set date
      </button>
    );
  }

  if (!canEdit) {
    return <DetailNextConnectBadge date={date} className={className} />;
  }

  return (
    <button
      type="button"
      onClick={startEdit}
      disabled={saving}
      className={`rounded-xl transition hover:brightness-[0.98] focus:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-1 disabled:opacity-50 ${className}`}
      title="Click to change next connect date"
      aria-label="Edit next connect date"
    >
      <DetailNextConnectBadge date={date} />
    </button>
  );
}
