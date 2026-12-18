import { clsx } from 'clsx';
import { User, Mail, Phone } from 'lucide-react';
import { Avatar } from '../Avatar';
import { Badge } from '../Badge';
import { getNextConnectFlagLabel, getNextConnectFlagVariant } from '../NextConnectFlag/NextConnectFlag';
import { formatRelativeTime, formatTableDate, ownerDisplayFromUser } from '../../utils/crmTableFormat';

const cell = {
  created: {
    wrap: 'min-w-[130px]',
    wrapCenter: 'text-center',
    date: 'whitespace-nowrap text-sm font-semibold text-ink',
    relative: 'text-sm font-normal text-ink-2',
  },
  owner: {
    row: 'flex min-w-[180px] items-center gap-2',
    label: 'min-w-0 flex-1 truncate font-semibold text-ink',
    icon: 'h-4 w-4 flex-shrink-0 text-ink-3',
  },
  status: {
    pill: (active) =>
      clsx(
        'inline-flex rounded-pill px-2.5 py-1 text-xs font-medium capitalize',
        active ? 'bg-sage text-sage-ink' : 'bg-canvas-2 text-ink-2'
      ),
  },
  role: {
    secondary:
      'inline-flex rounded-pill bg-canvas-2 px-2.5 py-1 text-xs font-medium text-ink-2',
  },
};

function truncateClamped(text, max = 100) {
  if (text == null || text === '') return '';
  const s = String(text).replace(/\s+/g, ' ').trim();
  if (s.length <= max) return s;
  return `${s.slice(0, max)}…`;
}

/**
 * Default truncated text cell (lead companies, client accounts, deals).
 */
export function TableCellText({
  value,
  emphasized = false,
  nowrap = false,
  capitalize = false,
  maxWidthClass = 'max-w-[200px]',
  className,
}) {
  const display = value != null && value !== '' ? String(value) : null;
  return (
    <span
      className={clsx(
        'inline-block text-sm',
        emphasized && 'whitespace-nowrap font-semibold text-ink',
        !emphasized && nowrap && 'whitespace-nowrap text-ink-2',
        !emphasized && !nowrap && maxWidthClass,
        !emphasized && !nowrap && 'truncate whitespace-nowrap text-ink-2',
        capitalize && 'capitalize',
        className
      )}
      title={display || ''}
    >
      {display || '—'}
    </span>
  );
}

/**
 * Industry / priority pill: orange border, uppercase (CRM list tables).
 */
export function TableCellOrangePill({ value, emptyLabel = '—', className }) {
  const raw = value != null && String(value).trim() !== '' ? String(value).replace(/_/g, ' ').trim() : '';
  if (!raw) {
    return (
      <span className={clsx('text-sm text-ink-3', className)}>
        {emptyLabel}
      </span>
    );
  }
  return (
    <span
      className={clsx(
        'inline-flex rounded-pill bg-accent-soft px-2.5 py-1 text-xs font-medium text-accent',
        className
      )}
    >
      {raw.toUpperCase()}
    </span>
  );
}

/**
 * Source column (capitalize, N/A when empty) — lead companies pattern.
 */
export function TableCellSource({ value, className }) {
  const s = value ? String(value).replace(/_/g, ' ') : '';
  return (
    <span className={clsx('whitespace-nowrap text-sm capitalize text-ink-2', className)}>
      {s || 'N/A'}
    </span>
  );
}

/**
 * Notes / description: two-line clamp, lead companies pattern.
 */
export function TableCellMultiline({
  text,
  maxChars = 100,
  maxWidthClass = 'max-w-[200px]',
  className,
}) {
  const t = text == null || text === '' ? '' : String(text).replace(/\s+/g, ' ').trim();
  const display = t ? truncateClamped(t, maxChars) : '';
  if (!t) {
    return <span className={clsx('text-sm text-ink-3', className)}>—</span>;
  }
  return (
    <span
      className={clsx('inline-block line-clamp-2 text-sm text-ink-2', maxWidthClass, className)}
      title={t}
    >
      {display}
    </span>
  );
}

/**
 * Primary contact: mail + phone rows (lead companies list).
 */
export function TableCellPrimaryContact({ email, phone, className }) {
  return (
    <div className={clsx('min-w-[200px] space-y-1', className)}>
      <div className="flex items-center gap-2 text-sm text-ink">
        <Mail className="h-4 w-4 flex-shrink-0 text-ink-3" aria-hidden />
        <span className="truncate">{email || 'No email'}</span>
      </div>
      <div className="flex items-center gap-2 text-sm text-ink-2">
        <Phone className="h-4 w-4 flex-shrink-0 text-ink-3" aria-hidden />
        <span className="truncate">{phone || 'No contact'}</span>
      </div>
    </div>
  );
}

/**
 * Deal / entity title + subtitle stack (lead company name + caption).
 */
export function TableCellTitleSubtitle({ title, subtitle, subtitleTitle, className }) {
  const sub =
    subtitle != null && String(subtitle).trim() !== '' ? String(subtitle).trim() : '—';
  return (
    <div className={clsx('min-w-0 flex-1', className)}>
      <div className="truncate font-medium text-ink">{title || '—'}</div>
      <div
        className="truncate text-sm text-ink-2"
        title={subtitleTitle ?? (typeof subtitle === 'string' ? subtitle : undefined)}
      >
        {sub}
      </div>
    </div>
  );
}

/**
 * Probability bar + percent (deals table).
 */
export function TableCellProbability({ value, className }) {
  const p = Math.min(100, Math.max(0, Number(value) || 0));
  return (
    <div className={clsx('flex min-w-[120px] items-center gap-2', className)}>
      <div className="h-1.5 min-w-[56px] flex-1 overflow-hidden rounded-full bg-canvas-2">
        <div className="h-full rounded-full bg-accent transition-all" style={{ width: `${p}%` }} />
      </div>
      <span className="whitespace-nowrap text-sm font-medium text-ink-2">{p}%</span>
    </div>
  );
}

/**
 * Created column: absolute date (bold) + relative time (muted), matching CRM contacts table.
 */
export function TableCellCreated({
  dateString,
  align = 'start',
  showRelative = true,
  /** 'auto' detects date-only / midnight UTC; use 'calendar' for start/due fields */
  dateMode = 'auto',
  className,
}) {
  const dateOpts = dateMode === 'auto' ? {} : { dateMode };
  const date = formatTableDate(dateString, dateOpts);
  const relative = showRelative ? formatRelativeTime(dateString, dateOpts) : '';
  return (
    <div
      className={clsx(
        cell.created.wrap,
        align === 'center' && cell.created.wrapCenter,
        className
      )}
    >
      <div className={cell.created.date}>{date}</div>
      {showRelative ? <div className={cell.created.relative}>{relative || '—'}</div> : null}
    </div>
  );
}

/**
 * Single-line date (e.g. Updated column).
 */
export function TableCellDateOnly({ dateString, className }) {
  return (
    <div className={clsx('min-w-[120px] whitespace-nowrap text-sm text-ink-2', className)}>
      {formatTableDate(dateString)}
    </div>
  );
}

/**
 * Owner / Account manager / Assigned to: avatar + label + person icon (contacts table pattern).
 */
export function TableCellOwner({
  user,
  label: labelProp,
  avatarFallback: fallbackProp,
  avatarClassName,
  showIcon = true,
  className,
}) {
  const derived = ownerDisplayFromUser(user);
  const label = labelProp ?? derived.label;
  const avatarFallback = fallbackProp ?? derived.avatarFallback;
  return (
    <div className={clsx(cell.owner.row, className)}>
      <Avatar
        fallback={avatarFallback}
        alt={label}
        size="sm"
        className={clsx('flex-shrink-0', avatarClassName)}
      />
      <span className={cell.owner.label}>{label}</span>
      {showIcon ? <User className={cell.owner.icon} aria-hidden /> : null}
    </div>
  );
}

const STATUS_PILL_CLASS = {
  ACTIVE: 'bg-sage text-sage-ink',
  LEAD: 'bg-sky-soft text-sky-ink',
  ONBOARDING: 'bg-sky-soft text-sky-ink',
  AT_RISK: 'bg-sand-soft text-sand-ink',
  PAUSED: 'bg-canvas-2 text-ink-2',
  COMPLETED: 'bg-sage text-sage-ink',
  INACTIVE: 'bg-canvas-2 text-ink-2',
  CHURNED: 'bg-rose-soft text-rose-ink',
};

/**
 * CRM status pill for contacts and client accounts.
 */
export function TableCellStatusPill({ status, className }) {
  const s = (status || 'ACTIVE').toString().toUpperCase();
  const tone = STATUS_PILL_CLASS[s] || STATUS_PILL_CLASS.INACTIVE;
  return (
    <span
      className={clsx(
        'inline-flex rounded-pill px-2.5 py-1 text-xs font-medium capitalize',
        tone,
        className
      )}
    >
      {s.replace(/_/g, ' ').toLowerCase()}
    </span>
  );
}

/**
 * Role column: primary contact badge, custom role chip, or em dash.
 */
export function TableCellRole({ isPrimaryContact, roleLabel, className }) {
  if (isPrimaryContact) {
    return (
      <div className={className}>
        <Badge variant="success" className="whitespace-nowrap font-medium">
          PRIMARY CONTACT
        </Badge>
      </div>
    );
  }
  if (roleLabel?.trim()) {
    return (
      <span className={clsx(cell.role.secondary, className)}>{roleLabel.trim()}</span>
    );
  }
  return <span className={clsx('text-sm text-ink-3', className)}>—</span>;
}

const leadStatusConfig = {
  new: { variant: 'primary', label: 'New' },
  contacted: { variant: 'warning', label: 'Contacted' },
  qualified: { variant: 'success', label: 'Qualified' },
  lost: { variant: 'danger', label: 'Lost' },
  converted: { variant: 'success', label: 'Converted' },
  // Legacy CLIENT status is treated as Qualified in the pipeline.
  client: { variant: 'success', label: 'Qualified' },
};

/**
 * Lead company row status (pipeline + converted).
 */
export function TableCellLeadStatus({ company, className }) {
  const isConverted =
    company?.status?.toUpperCase() === 'CONVERTED' ||
    Boolean(company?.convertedAccount);
  if (isConverted) {
    return (
      <div className={className}>
        <Badge variant="success" className="font-semibold">
          CONVERTED
        </Badge>
      </div>
    );
  }
  const status = company?.status?.toLowerCase() || 'new';
  const config = leadStatusConfig[status] || leadStatusConfig.new;
  return (
    <div className={className}>
      <Badge variant={config.variant} className="font-semibold">
        {config.label.toUpperCase()}
      </Badge>
    </div>
  );
}

const nextConnectBadgeVariant = {
  today: 'warning',
  future: 'success',
  overdue: 'orange',
};

/**
 * Next connect date — status-style pill (CRM lead companies table).
 */
export function TableCellNextConnect({ date, className }) {
  const flagVariant = getNextConnectFlagVariant(date);
  if (!flagVariant) {
    return <span className={clsx('text-sm text-ink-3', className)}>—</span>;
  }
  const label = getNextConnectFlagLabel(date);
  return (
    <div className={clsx('min-w-[100px]', className)}>
      <Badge
        variant={nextConnectBadgeVariant[flagVariant]}
        className="whitespace-nowrap font-semibold uppercase"
        title={
          flagVariant === 'today'
            ? 'Connect today'
            : flagVariant === 'future'
              ? `Next connect ${label}`
              : `Overdue — was ${label}`
        }
      >
        {label}
      </Badge>
    </div>
  );
}

export { formatRelativeTime, formatTableDate, ownerDisplayFromUser };
