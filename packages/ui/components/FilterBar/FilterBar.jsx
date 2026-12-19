import { clsx } from 'clsx'

/**
 * Compact filter row inside one white card: label + control pairs that line up on a 40px baseline.
 * Put `Select` / `Input` (with `containerClassName="w-48"`) or `FilterField` inside; `actions` sits on the right.
 */
export function FilterBar({ children, actions, className }) {
  return (
    <div className={clsx('flex flex-wrap items-end gap-3 rounded-card bg-white p-4 shadow-card', className)}>
      {children}
      {actions ? <div className="ml-auto flex items-center gap-2">{actions}</div> : null}
    </div>
  )
}

/** Wrapper for a non-Select control that needs the same small label above it. */
export function FilterField({ label, children, className }) {
  return (
    <div className={clsx(className)}>
      {label ? <span className="mb-1.5 block text-xs font-medium text-ink-2">{label}</span> : null}
      {children}
    </div>
  )
}

export default FilterBar
