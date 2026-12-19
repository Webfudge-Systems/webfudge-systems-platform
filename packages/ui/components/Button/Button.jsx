import { clsx } from 'clsx'

export function Button({
  children,
  variant = 'primary',
  size = 'md',
  rounded = 'default', // "default" = rounded-lg, "pill" = rounded-full
  className,
  disabled,
  as: Component = 'button',
  ...props
}) {
  const variants = {
    primary: 'bg-accent hover:bg-orange-600 text-white',
    secondary: 'bg-white hover:bg-canvas border border-line text-ink',
    outline: 'bg-transparent border border-accent/60 hover:bg-accent-soft text-accent',
    ghost: 'hover:bg-canvas-2 text-ink-2 hover:text-ink',
    muted: 'bg-canvas-2/70 hover:bg-canvas-2 text-ink-2 hover:text-ink focus:ring-ink-3',
    danger: 'bg-rose-ink hover:bg-red-800 text-white',
  }

  const sizes = {
    sm: 'px-3.5 py-1.5 text-[13px]',
    md: 'h-10 px-5 text-[13px]',
    lg: 'px-6 py-3 text-base',
  }

  const roundedStyles = {
    default: 'rounded-ctl',
    pill: 'rounded-full',
  }

  return (
    <Component
      className={clsx(
        'inline-flex items-center justify-center font-medium transition-colors duration-150',
        'focus:outline-none focus-visible:ring-2 focus-visible:ring-accent/30 focus-visible:ring-offset-1',
        'disabled:opacity-50 disabled:cursor-not-allowed',
        roundedStyles[rounded],
        variants[variant],
        sizes[size],
        className
      )}
      disabled={Component === 'button' ? disabled : undefined}
      {...props}
    >
      {children}
    </Component>
  )
}

export default Button
