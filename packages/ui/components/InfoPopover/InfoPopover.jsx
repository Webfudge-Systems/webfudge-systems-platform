'use client'

import { useEffect, useRef, useState } from 'react'
import { clsx } from 'clsx'
import { Info } from 'lucide-react'

/** Quiet "i" button that opens a small white popover (click, focus or hover). */
export function InfoPopover({ children, label = 'More info', align = 'left', className }) {
  const [open, setOpen] = useState(false)
  const ref = useRef(null)

  useEffect(() => {
    if (!open) return undefined
    const onDown = (e) => {
      if (!ref.current?.contains(e.target)) setOpen(false)
    }
    const onKey = (e) => e.key === 'Escape' && setOpen(false)
    document.addEventListener('mousedown', onDown)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('mousedown', onDown)
      document.removeEventListener('keydown', onKey)
    }
  }, [open])

  return (
    <span
      ref={ref}
      className={clsx('relative inline-flex', className)}
      onMouseEnter={() => setOpen(true)}
      onMouseLeave={() => setOpen(false)}
    >
      <button
        type="button"
        aria-label={label}
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
        className="grid h-8 w-8 place-items-center rounded-full border border-line bg-white text-ink-2 transition-colors hover:border-ink-3 hover:text-ink focus:outline-none focus-visible:ring-2 focus-visible:ring-accent/30"
      >
        <Info className="h-4 w-4" aria-hidden />
      </button>
      {open ? (
        <div
          role="tooltip"
          className={clsx(
            'fudge-pop absolute top-full z-30 mt-2 w-80 rounded-2xl border border-line bg-white p-4 text-[13px] leading-relaxed text-ink-2 shadow-[0_12px_32px_-8px_rgba(26,26,23,0.18)]',
            align === 'right' ? 'right-0 origin-top-right' : 'left-0 origin-top-left'
          )}
        >
          {children}
        </div>
      ) : null}
    </span>
  )
}

export default InfoPopover
