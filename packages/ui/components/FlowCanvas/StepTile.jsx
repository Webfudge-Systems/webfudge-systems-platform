import { clsx } from 'clsx'
import { Circle } from 'lucide-react'

const TINTS = {
  accent: 'bg-accent-soft text-accent',
  sky: 'bg-sky-soft text-sky-ink',
  sage: 'bg-sage text-sage-ink',
  sand: 'bg-sand-soft text-sand-ink',
  rose: 'bg-rose-soft text-rose-ink',
  neutral: 'bg-canvas text-ink-2',
  ink: 'bg-ink text-white',
}

/** Soft tinted square with a step's icon. The same step wears the same tile in the palette, on the canvas and in its settings. */
export function StepTile({ icon: Icon = Circle, tint = 'neutral', size = 'md', className }) {
  return (
    <span className={clsx('grid shrink-0 place-items-center rounded-ctl', size === 'sm' ? 'h-8 w-8' : 'h-9 w-9', TINTS[tint] || TINTS.neutral, className)}>
      <Icon className="h-4 w-4" strokeWidth={1.75} aria-hidden />
    </span>
  )
}
