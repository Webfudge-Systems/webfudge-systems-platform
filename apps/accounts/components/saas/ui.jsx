'use client'

/**
 * Sign-in, sign-up and setup screens: the shared fields and buttons, a size larger than inside the apps.
 * Everything behind the sign-in uses `@webfudge/ui` directly.
 */

import { useEffect, useRef } from 'react'
import { Button as UiButton, InlineNotice, Input, PageLoader, PasswordInput as UiPasswordInput, Select } from '@webfudge/ui'

const cx = (...c) => c.filter(Boolean).join(' ')
const FIELD = 'h-12 rounded-card text-[15px]'
const named = (label, optional) => (optional ? `${label} (optional)` : label)

export function FullPageSpinner() {
  return <PageLoader />
}

export function Button({ variant = 'primary', className, ...props }) {
  return <UiButton variant={variant} rounded="pill" className={cx('h-12 gap-2 px-6 text-[15px]', className)} {...props} />
}

export function TextInput({ label, optional, className, ...props }) {
  return <Input label={named(label, optional)} className={cx(FIELD, className)} {...props} />
}

export function PasswordInput(props) {
  return <UiPasswordInput className={FIELD} {...props} />
}

/** `options` are [value, text] pairs; `onChange` gets an event-like { target: { value } }, as TextInput does. */
export function SelectInput({ options, onChange, placeholder, ...props }) {
  return <Select {...props} options={options.map(([value, label]) => ({ value, label }))} onChange={(value) => onChange({ target: { value: value || '' } })} placeholder={placeholder} allowEmpty />
}

export function Alert({ tone = 'error', children, className }) {
  return <InlineNotice tone={tone === 'warn' ? 'warning' : tone} className={className}>{children}</InlineNotice>
}

/** Six single-digit boxes; supports typing, backspace, arrows and pasting the whole code. */
export function CodeInput({ value, onChange, onComplete, disabled, error }) {
  const refs = useRef([])
  // Latest digits, updated synchronously so fast typing and autofill never read a stale value.
  const current = useRef(null)
  if (current.current === null || current.current.join('') !== value) {
    current.current = Array.from({ length: 6 }, (_, i) => value[i] || '')
  }
  const digits = Array.from({ length: 6 }, (_, i) => value[i] || '')

  useEffect(() => {
    refs.current[0]?.focus()
  }, [])

  const commit = (next) => {
    current.current = next
    const joined = next.join('')
    onChange(joined)
    if (joined.length === 6) onComplete?.(joined)
  }

  /** Writes one or more digits starting at `index` (typing, autofill or a fast burst of keys). */
  const fillFrom = (index, incoming) => {
    const next = current.current.slice()
    let i = index
    for (const ch of incoming) {
      if (i > 5) break
      next[i] = ch
      i += 1
    }
    commit(next)
    refs.current[Math.min(i, 5)]?.focus()
  }

  const setAt = (index, digit) => {
    const next = current.current.slice()
    next[index] = digit
    commit(next)
  }

  return (
    <fieldset>
      <legend className="mb-2 text-sm font-semibold">Verification code</legend>
      <div className="grid grid-cols-6 gap-2 sm:gap-3">
        {digits.map((d, i) => (
          <input
            key={i}
            ref={(el) => (refs.current[i] = el)}
            value={d}
            disabled={disabled}
            inputMode="numeric"
            autoComplete={i === 0 ? 'one-time-code' : 'off'}
            aria-label={`Digit ${i + 1}`}
            className={cx(
              'h-14 w-full rounded-card border bg-white text-center text-2xl font-semibold outline-none transition focus:border-accent focus:ring-4 focus:ring-accent/15 sm:h-16',
              error ? 'border-rose-ink' : 'border-line'
            )}
            onChange={(e) => {
              const typed = e.target.value.replace(/\D/g, '')
              if (!typed) return
              // The box may already hold a digit: keep only what was just typed.
              const old = current.current[i]
              const incoming = old && typed.length > 1 && typed.startsWith(old) ? typed.slice(1) : old && typed.length > 1 && typed.endsWith(old) ? typed.slice(0, -1) : typed
              fillFrom(i, incoming)
            }}
            onKeyDown={(e) => {
              if (e.key === 'Backspace') {
                e.preventDefault()
                if (digits[i]) setAt(i, '')
                else if (i > 0) {
                  refs.current[i - 1]?.focus()
                  setAt(i - 1, '')
                }
              } else if (e.key === 'ArrowLeft') refs.current[i - 1]?.focus()
              else if (e.key === 'ArrowRight') refs.current[i + 1]?.focus()
            }}
            onPaste={(e) => {
              const pasted = e.clipboardData.getData('text').replace(/\D/g, '').slice(0, 6)
              if (!pasted) return
              e.preventDefault()
              fillFrom(pasted.length === 6 ? 0 : i, pasted)
            }}
          />
        ))}
      </div>
    </fieldset>
  )
}
