import { clsx } from 'clsx'

// Tinted pills, no border. Four semantic tints plus neutral; hue-specific names fold into them.
const NEUTRAL = 'bg-canvas-2 text-ink-2'
const SAGE = 'bg-sage text-sage-ink'
const SKY = 'bg-sky-soft text-sky-ink'
const SAND = 'bg-sand-soft text-sand-ink'
const ROSE = 'bg-rose-soft text-rose-ink'
const ACCENT = 'bg-accent-soft text-accent'

const variants = {
  default: NEUTRAL,
  primary: ACCENT,
  success: SAGE,
  warning: SAND,
  danger: ROSE,
  error: ROSE,
  info: SKY,
  orange: ACCENT,
  cyan: SKY,
  purple: SKY,
  pink: ROSE,
  gray: NEUTRAL,

  // Status badges
  new: SKY,
  active: SAGE,
  pending: SAND,
  completed: SAGE,
  cancelled: ROSE,
  qualified: SKY,
  contacted: SKY,
  lost: NEUTRAL,
}

const sizes = {
  sm: 'text-[11px] px-2 py-0.5 rounded-pill',
  md: 'text-xs px-2.5 py-1 rounded-pill',
  lg: 'text-sm px-3 py-1.5 rounded-pill',
}

export function Badge({
  children,
  variant = 'default',
  size = 'md',
  dot = false,
  className,
  ...props
}) {
  return (
    <span
      className={clsx(
        'inline-flex items-center font-medium',
        variants[variant] || variants.default,
        sizes[size],
        dot && 'gap-1.5',
        className
      )}
      {...props}
    >
      {dot && <span className="w-1.5 h-1.5 rounded-full bg-current" />}
      {children}
    </span>
  )
}

export default Badge
