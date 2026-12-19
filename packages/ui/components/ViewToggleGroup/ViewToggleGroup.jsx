'use client';

import { clsx } from 'clsx';

/**
 * Segmented control chrome for table / kanban / list view icons (used after TabsWithActions tabs).
 */
export function ViewToggleGroup({ children, className, 'aria-label': ariaLabel = 'View layout' }) {
  return (
    <div
      role="toolbar"
      aria-label={ariaLabel}
      className={clsx(
        'inline-flex items-center gap-0.5 rounded-pill bg-canvas p-1',
        className
      )}
    >
      {children}
    </div>
  );
}

/**
 * Single icon toggle inside ViewToggleGroup — no outer border (group supplies chrome).
 */
export function ViewToggleButton({ active, onClick, title, children, className, ...rest }) {
  return (
    <button
      type="button"
      title={title}
      aria-label={title}
      aria-pressed={active}
      onClick={onClick}
      className={clsx(
        'flex h-8 w-8 shrink-0 items-center justify-center rounded-pill transition-colors',
        active
          ? 'bg-accent text-white'
          : 'text-ink-3 hover:text-ink',
        className
      )}
      {...rest}
    >
      {children}
    </button>
  );
}

export default ViewToggleGroup;
