'use client'

import { useIsomorphicLayoutEffect } from '../../hooks/useMotion'
import { useRef } from 'react'

/**
 * Text whose characters settle into place, and again for the ones that change ("12" -> "18" moves only the 8).
 * It never shows an in-between number, so a money value is always the real one. Anything that is not a
 * short string or number renders untouched.
 */
export function AnimatedValue({ value }) {
  const text = typeof value === 'number' || typeof value === 'string' ? String(value) : null
  const seen = useRef(false)
  useIsomorphicLayoutEffect(() => {
    seen.current = true
  }, [])

  if (text === null || text.length > 16) return value ?? null
  // Array.from keeps surrogate pairs together; the shaped scripts we use here (digits, ₹, L, k) do not join.
  return (
    <>
      <span className="sr-only">{text}</span>
      <span aria-hidden="true">
        {Array.from(text).map((ch, i) => (
          <span
            key={`${i}-${ch}`}
            className="fudge-char"
            style={{ animationDelay: `${(seen.current ? 0 : 80) + i * 22}ms` }}
          >
            {ch}
          </span>
        ))}
      </span>
    </>
  )
}

export default AnimatedValue
