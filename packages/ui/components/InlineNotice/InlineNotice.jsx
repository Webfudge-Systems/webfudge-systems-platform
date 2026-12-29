import { clsx } from 'clsx'

const TONES = {
  error: 'bg-rose-soft text-rose-ink',
  success: 'bg-sage text-sage-ink',
  warning: 'bg-sand-soft text-sand-ink',
  info: 'bg-sky-soft text-sky-ink',
}

/** Soft tinted one-line notice (errors, saved confirmations, hints). No borders. */
export function InlineNotice({ tone = 'info', children, className }) {
  return (
    <p
      role={tone === 'error' ? 'alert' : 'status'}
      className={clsx('fudge-rise rounded-ctl px-4 py-2.5 text-sm', TONES[tone] || TONES.info, className)}
    >
      {children}
    </p>
  )
}

export default InlineNotice
