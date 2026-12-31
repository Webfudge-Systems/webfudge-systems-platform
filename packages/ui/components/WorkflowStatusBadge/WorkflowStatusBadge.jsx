import { clsx } from 'clsx';

const statusConfig = {
  draft: {
    label: 'Draft',
    classes: 'bg-canvas text-ink-2',
    dot: 'bg-ink-3',
  },
  active: {
    label: 'Active',
    classes: 'bg-sage text-sage-ink',
    dot: 'bg-sage-ink',
  },
  paused: {
    label: 'Paused',
    classes: 'bg-sand-soft text-sand-ink',
    dot: 'bg-sand-ink',
  },
  error: {
    label: 'Error',
    classes: 'bg-rose-soft text-rose-ink',
    dot: 'bg-rose-ink',
  },
};

export function WorkflowStatusBadge({ status = 'draft', className, size = 'md' }) {
  const config = statusConfig[status] || statusConfig.draft;

  const sizeClasses = {
    sm: 'px-2 py-0.5 text-xs',
    md: 'px-2.5 py-1 text-xs',
    lg: 'px-3 py-1.5 text-sm',
  };

  return (
    <span
      className={clsx(
        'inline-flex items-center gap-1.5 rounded-full font-medium',
        config.classes,
        sizeClasses[size] || sizeClasses.md,
        className
      )}
    >
      <span className={clsx('w-1.5 h-1.5 rounded-full flex-shrink-0', config.dot)} />
      {config.label}
    </span>
  );
}

export default WorkflowStatusBadge;
