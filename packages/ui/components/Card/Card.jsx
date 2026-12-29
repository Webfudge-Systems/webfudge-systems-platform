import { clsx } from 'clsx'

/** Fudge Minimal UI: white cards sit on the cream canvas by contrast; almost no shadow. */
const CARD_SHADOW_MAJOR = 'shadow-card'

const CARD_SHADOW_MAJOR_HOVER = 'hover:shadow-[0_4px_18px_rgba(21,20,15,0.07)]'

export function Card({
  children,
  className,
  title,
  subtitle,
  actions,
  padding = true,
  hoverable = false,
  variant = 'default',
  glass = false,
  gradient = false,
  gradientType = 'glass',
  onClick,
  ...props
}) {
  const variants = {
    default: clsx('bg-white border-0', CARD_SHADOW_MAJOR),
    elevated: clsx('bg-white border-0', CARD_SHADOW_MAJOR),
    outlined: 'bg-white border border-line',
    ghost: 'bg-transparent border-0',
    glass: clsx('bg-white border-0', CARD_SHADOW_MAJOR),
    'glass-strong': clsx('bg-white border-0', CARD_SHADOW_MAJOR),
  }

  // Gradients are retired in the minimal language: every gradientType renders as a flat tint.
  const gradientVariants = {
    glass: 'bg-white',
    warm: 'bg-accent-soft/40',
    sunset: 'bg-accent-soft/60',
    coral: 'bg-rose-soft/50',
    peach: 'bg-accent-soft/40',
  }

  const getVariantClasses = () => {
    if (gradient && gradientType) {
      return clsx(gradientVariants[gradientType] || 'bg-white', 'border-0', CARD_SHADOW_MAJOR)
    }
    if (glass) {
      return variants.glass
    }
    return variants[variant] || variants.default
  }

  const getHoverClasses = () => {
    if (glass || gradient || variant === 'elevated' || variant === 'default') {
      return CARD_SHADOW_MAJOR_HOVER
    }
    return 'hover:shadow-[0_4px_18px_rgba(21,20,15,0.07)] hover:border-ink-3/40'
  }

  return (
    <div
      className={clsx(
        'rounded-card transition duration-200',
        getVariantClasses(),
        hoverable && `${getHoverClasses()} cursor-pointer hover:-translate-y-0.5 active:translate-y-0`,
        padding && 'p-6',
        className
      )}
      onClick={onClick}
      {...props}
    >
      {(title || subtitle || actions) && (
        <div className="flex items-start justify-between mb-5">
          <div>
            {title && (
              <h3
                className="text-base font-semibold text-ink"
              >
                {title}
              </h3>
            )}
            {subtitle && (
              <p
                className="mt-0.5 text-xs text-ink-3"
              >
                {subtitle}
              </p>
            )}
          </div>
          {actions && <div className="flex items-center gap-2">{actions}</div>}
        </div>
      )}
      {children}
    </div>
  )
}

export default Card
