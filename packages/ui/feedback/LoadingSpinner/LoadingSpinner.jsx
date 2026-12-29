'use client'

import { clsx } from 'clsx'

const SIZES = { sm: 'h-4 w-4', md: 'h-6 w-6', lg: 'h-8 w-8', xl: 'h-10 w-10' }

/**
 * The one spinner: a thin arc in the current text colour. Use it inside buttons and beside short text;
 * for anything that will be replaced by content, use a skeleton (see ../Skeleton).
 */
export function Spinner({ className = 'h-4 w-4' }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" aria-hidden="true" className={clsx('fudge-spin shrink-0', className)}>
      <circle cx="12" cy="12" r="9" stroke="currentColor" strokeWidth="2.5" opacity="0.18" />
      <path d="M21 12a9 9 0 0 0-9-9" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" />
    </svg>
  )
}

/** Spinner with an optional line under it, for short waits that have no content shape. */
export default function LoadingSpinner({ size = 'md', message = null, fullScreen = false }) {
  const spinner = (
    <div role="status" className="fudge-loading flex flex-col items-center justify-center gap-3">
      <Spinner className={clsx(SIZES[size] || SIZES.md, 'text-accent')} />
      {message ? <p className="text-sm text-ink-2">{message}</p> : <span className="sr-only">Loading</span>}
    </div>
  )
  if (!fullScreen) return spinner
  return <div className="fixed inset-0 z-50 flex items-center justify-center bg-canvas/80 backdrop-blur-sm">{spinner}</div>
}

/** Full-page wait with nothing to outline yet (sign-in, redirects). */
export function PageLoader({ message = null }) {
  return (
    <div className="flex min-h-screen items-center justify-center bg-canvas">
      <LoadingSpinner size="lg" message={message} />
    </div>
  )
}
