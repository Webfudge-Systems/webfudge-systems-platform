'use client';

/** Shared Fudge Minimal kanban pieces: plain columns on canvas, white rounded cards. */

export function formatINR(v) {
  if (v == null || Number.isNaN(Number(v))) return null;
  return '₹' + Number(v).toLocaleString('en-IN');
}

export function formatShortDate(value) {
  if (!value) return null;
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return null;
  return d.toLocaleDateString('en-IN', { day: '2-digit', month: 'short' });
}

export function personName(user) {
  if (!user || typeof user !== 'object') return null;
  return (
    [user.firstName, user.lastName].filter(Boolean).join(' ').trim() ||
    user.username ||
    user.email ||
    null
  );
}

export function InitialsAvatar({ name, className = '' }) {
  const parts = String(name || '?')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  const initials = ((parts[0]?.[0] || '?') + (parts.length > 1 ? parts[parts.length - 1][0] : '')).toUpperCase();
  return (
    <span
      className={`grid h-9 w-9 shrink-0 select-none place-items-center rounded-full bg-accent-soft text-[13px] font-semibold text-accent ${className}`}
      aria-hidden
    >
      {initials}
    </span>
  );
}

const CHIP_TONES = {
  neutral: 'bg-canvas text-ink-2',
  won: 'bg-sage text-sage-ink',
  lost: 'bg-rose-soft text-rose-ink',
};

export function ValueChip({ children, tone = 'neutral' }) {
  return (
    <span
      className={`inline-flex h-[22px] items-center whitespace-nowrap rounded-pill px-[9px] text-xs font-medium tabular-nums ${
        CHIP_TONES[tone] || CHIP_TONES.neutral
      }`}
    >
      {children}
    </span>
  );
}

/** Droppable column container: canvas fill, plain header (name + muted count), muted total at the foot. */
export function KanbanColumnShell({ innerRef, label, count, isOver, footer, children }) {
  return (
    <div
      ref={innerRef}
      className={[
        'flex min-h-[420px] min-w-[272px] max-w-[300px] flex-shrink-0 flex-col gap-2.5 rounded-2xl p-3 transition-colors duration-150',
        isOver ? 'bg-accent-soft/60 ring-2 ring-accent' : 'bg-canvas',
      ].join(' ')}
    >
      <div className="flex items-center justify-between px-1 pt-0.5">
        <h3 className="text-[13px] font-semibold text-ink">{label}</h3>
        <span className="text-xs font-medium tabular-nums text-ink-3">{count}</span>
      </div>
      <div className="flex flex-1 flex-col gap-2.5 overflow-y-auto">{children}</div>
      {footer ? <p className="px-1 text-xs font-medium tabular-nums text-ink-3">{footer}</p> : null}
    </div>
  );
}

export function KanbanEmpty({ isOver, label }) {
  return (
    <div
      className={`flex flex-1 flex-col items-center justify-center rounded-xl p-4 text-center transition-colors ${
        isOver ? 'bg-white' : 'bg-white/50'
      }`}
    >
      <p className="text-xs text-ink-3">{isOver ? 'Release to move here' : label}</p>
    </div>
  );
}

export function kanbanCardClass({ canMove, isDragging, overlay }) {
  return [
    'group relative flex flex-col gap-2.5 rounded-2xl bg-white p-3.5 transition-shadow',
    canMove ? 'cursor-grab active:cursor-grabbing' : 'cursor-default',
    isDragging ? 'opacity-25' : 'hover:shadow-[0_4px_18px_rgba(21,20,15,0.07)]',
    overlay ? 'rotate-1 shadow-[0_8px_28px_rgba(21,20,15,0.12)] ring-2 ring-accent/30 !opacity-100' : '',
  ]
    .filter(Boolean)
    .join(' ');
}
