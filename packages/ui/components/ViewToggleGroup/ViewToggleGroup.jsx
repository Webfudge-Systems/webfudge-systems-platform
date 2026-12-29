'use client';

import { Children, useMemo } from 'react';
import { clsx } from 'clsx';
import { useSlidingPill } from '../../hooks/useMotion';
import { SlidingPill } from '../SegmentedControl/SlidingPill';

/**
 * Segmented control chrome for table / kanban / list view icons (used after TabsWithActions tabs).
 */
export function ViewToggleGroup({ children, className, 'aria-label': ariaLabel = 'View layout' }) {
  const activeIndex = useMemo(() => Children.toArray(children).findIndex((c) => c?.props?.active), [children]);
  const pill = useSlidingPill(activeIndex, activeIndex >= 0);
  return (
    <div
      ref={pill.trackRef}
      role="toolbar"
      aria-label={ariaLabel}
      className={clsx(
        'group/toggle relative inline-flex items-center gap-0.5 rounded-pill bg-canvas p-1',
        className
      )}
      data-pill={pill.ready && activeIndex >= 0 ? '' : undefined}
    >
      {activeIndex >= 0 ? <SlidingPill pill={pill} className="bg-accent" /> : null}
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
      data-active={Boolean(active)}
      onClick={onClick}
      className={clsx(
        'relative flex h-8 w-8 shrink-0 items-center justify-center rounded-pill transition-colors',
        active
          ? 'bg-accent text-white group-data-[pill]/toggle:bg-transparent'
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
