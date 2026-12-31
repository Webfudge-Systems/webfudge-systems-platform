'use client'

import { clsx } from 'clsx'
import { createPortal } from 'react-dom'

const TONES = {
  error: 'bg-rose-soft text-rose-ink',
  success: 'bg-sage text-sage-ink',
  warning: 'bg-sand-soft text-sand-ink',
  info: 'bg-sky-soft text-sky-ink',
}

/**
 * Soft tinted one-line notice (errors, saved confirmations, hints). No borders.
 * `floating` shows it over the bottom of the screen, for messages that go away by themselves:
 * the page under it never moves, so nobody clicks the wrong row.
 */
export function InlineNotice({ tone = 'info', children, className, floating = false }) {
  const notice = (
    <div
      role={tone === 'error' ? 'alert' : 'status'}
      className={clsx('fudge-rise rounded-ctl px-4 py-2.5 text-sm', TONES[tone] || TONES.info, floating && 'pointer-events-auto max-w-lg shadow-lg', className)}
    >
      {children}
    </div>
  )
  if (!floating) return notice
  if (typeof document === 'undefined') return null
  return createPortal(<div className="pointer-events-none fixed inset-x-0 bottom-6 z-[10000] flex justify-center px-20">{notice}</div>, document.body)
}

export default InlineNotice
