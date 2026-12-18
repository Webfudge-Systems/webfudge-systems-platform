/** Shared color tokens for dashboard stacked bar charts (Fudge Minimal UI: one accent, soft sage, hatched remainder) */

import { CHART } from './chartTokens'

export const STACK_SERIES = {
  overdue: {
    key: 'overdue',
    label: 'Overdue',
    color: CHART.accent,
    dot: 'bg-accent',
    text: 'text-accent',
    pill: 'bg-accent-soft text-accent ring-transparent',
  },
  pending: {
    key: 'pending',
    label: 'Pending',
    // Rendered with a hatch pattern in the stacked bar; this is the flat fallback.
    color: CHART.hatch,
    dot: 'bg-ink-3',
    text: 'text-ink-2',
    pill: 'bg-canvas-2 text-ink-2 ring-transparent',
  },
  completed: {
    key: 'completed',
    label: 'Completed',
    color: CHART.sageMid,
    dot: 'bg-sage-ink',
    text: 'text-sage-ink',
    pill: 'bg-sage text-sage-ink ring-transparent',
  },
}

export const STACK_ORDER = ['overdue', 'pending', 'completed']
