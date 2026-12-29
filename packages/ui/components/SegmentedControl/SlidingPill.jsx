'use client'

import { clsx } from 'clsx'

/** The moving background from useSlidingPill. Render it first inside the `relative` track. */
export function SlidingPill({ pill, className }) {
  if (!pill.box) return null
  const { left, top, width, height } = pill.box
  return (
    <span
      aria-hidden="true"
      className={clsx(
        'pointer-events-none absolute left-0 top-0 rounded-full',
        pill.animate && 'transition-[transform,width] duration-[260ms] ease-[cubic-bezier(0.23,1,0.32,1)] motion-reduce:transition-none',
        className
      )}
      style={{ width, height, transform: `translate(${left}px, ${top}px)` }}
    />
  )
}
