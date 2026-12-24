'use client'

import { forwardRef, useEffect, useRef } from 'react'
import { clsx } from 'clsx'

/**
 * The Fudge OS checkbox: a soft rounded box that fills with the accent and shows a white tick.
 * The box itself is styled once for every `input[type=checkbox]` in the Tailwind preset
 * (packages/config/tailwind.preset.js), so a raw checkbox and this component look identical.
 *
 *   <Checkbox label="Remember me" checked={v} onChange={setV} />
 *   <Checkbox label="Select all" checked={all} indeterminate={some && !all} onChange={toggleAll} />
 *
 * `onChange` receives the new boolean (and the DOM event as a second argument).
 * `description` adds a muted line under the label. `className` goes on the input,
 * `containerClassName` on the wrapping label.
 */
export const Checkbox = forwardRef(function Checkbox(
  { checked, onChange, label, description, indeterminate = false, disabled = false, className, containerClassName, ...props },
  forwardedRef
) {
  const innerRef = useRef(null)

  useEffect(() => {
    if (innerRef.current) innerRef.current.indeterminate = Boolean(indeterminate) && !checked
  }, [indeterminate, checked])

  const setRef = (node) => {
    innerRef.current = node
    if (typeof forwardedRef === 'function') forwardedRef(node)
    else if (forwardedRef) forwardedRef.current = node
  }

  return (
    <label
      className={clsx(
        'inline-flex items-start gap-2.5',
        disabled ? 'cursor-not-allowed' : 'cursor-pointer',
        containerClassName
      )}
    >
      <input
        ref={setRef}
        type="checkbox"
        checked={Boolean(checked)}
        onChange={(e) => onChange && onChange(e.target.checked, e)}
        disabled={disabled}
        className={clsx(label || description ? 'mt-px' : '', className)}
        {...props}
      />
      {(label || description) && (
        <span className={clsx('min-w-0 text-sm leading-[18px] text-ink', disabled && 'opacity-50')}>
          {label}
          {description ? <span className="mt-0.5 block text-xs leading-snug text-ink-2">{description}</span> : null}
        </span>
      )}
    </label>
  )
})

export default Checkbox
