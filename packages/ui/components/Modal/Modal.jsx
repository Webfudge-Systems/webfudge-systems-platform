'use client'

import { clsx } from 'clsx'
import { AlertTriangle, CheckCircle2, ChevronLeft, Info, X, XCircle } from 'lucide-react'
import { useCallback, useEffect, useId, useRef, useState } from 'react'
import { usePresence } from '../../hooks/useMotion'
import { NexaOrb } from '../FudgeAssistant/NexaOrb'

/** Opens with a soft pop and closes with a quick fade; while closing it keeps showing what was last open. */
export function Modal(props) {
  const { mounted, leaving } = usePresence(Boolean(props.isOpen))
  const lastOpen = useRef(props)
  if (props.isOpen) lastOpen.current = props
  if (!mounted) return null
  return <ModalView {...(leaving ? lastOpen.current : props)} leaving={leaving} />
}

function ModalView({
  isOpen,
  leaving,
  onClose,
  title,
  subtitle,
  description,
  icon: Icon,
  children,
  size = 'md',
  className,
  contentClassName,
  showCloseButton = true,
  closeOnBackdrop = true,
  variant = 'default',
  onBack,
  ...props
}) {
  const subtitleText = description ?? subtitle
  const uid = useId()
  const titleId = `modal-title-${uid}`
  const descId = `modal-desc-${uid}`
  const panelRef = useRef(null)
  const bodyRef = useRef(null)
  const [scrolled, setScrolled] = useState(false)
  const lastFocus = useRef(null)

  const sizes = {
    sm: 'max-w-md',
    md: 'max-w-lg',
    lg: 'max-w-2xl',
    xl: 'max-w-4xl',
    full: 'max-w-7xl',
  }

  useEffect(() => {
    if (isOpen && !leaving) {
      document.body.style.overflow = 'hidden'
    } else {
      document.body.style.overflow = 'unset'
    }

    return () => {
      document.body.style.overflow = 'unset'
    }
  }, [isOpen, leaving])

  // Esc closes, Tab stays inside the dialog, and focus returns to what opened it.
  const handleKeyDown = useCallback(
    (e) => {
      if (e.key === 'Escape' && closeOnBackdrop) {
        e.stopPropagation()
        onClose?.()
        return
      }
      if (e.key !== 'Tab' || !panelRef.current) return
      const items = panelRef.current.querySelectorAll(
        'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'
      )
      if (!items.length) return
      const first = items[0]
      const last = items[items.length - 1]
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault()
        last.focus()
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault()
        first.focus()
      }
    },
    [closeOnBackdrop, onClose]
  )

  useEffect(() => {
    if (!isOpen || leaving) return undefined
    lastFocus.current = document.activeElement
    const t = setTimeout(() => {
      if (panelRef.current && !panelRef.current.contains(document.activeElement)) panelRef.current.focus()
    }, 0)
    return () => {
      clearTimeout(t)
      lastFocus.current?.focus?.()
    }
  }, [isOpen, leaving])

  const handleBack = onBack ?? onClose

  if (variant === 'navPanel') {
    return (
      <div
        className={clsx('fixed inset-0 z-50 overflow-hidden', leaving && 'fudge-leave')}
        role="dialog"
        aria-modal="true"
        aria-labelledby={title ? 'modal-title' : undefined}
      >
        <div
          className="fudge-fade fixed inset-0 bg-ink/40 backdrop-blur-[2px]"
          onClick={closeOnBackdrop ? onClose : undefined}
          aria-hidden="true"
        />

        <div
          className={clsx(
            'fudge-panel fixed right-4 top-4 bottom-4 z-10 flex w-80 max-w-[calc(100vw-2rem)] flex-col overflow-hidden bg-white',
            'rounded-card shadow-[0_24px_64px_-16px_rgba(21,20,15,0.25)]',
            className
          )}
          {...props}
        >
          {(title || showCloseButton) && (
            <div className="flex shrink-0 items-center justify-between gap-3 border-b border-line bg-canvas p-4">
              <div className="flex min-w-0 items-center gap-3">
                <button
                  type="button"
                  onClick={handleBack}
                  className="shrink-0 rounded-lg p-1 text-ink-2 transition-colors hover:bg-canvas-2"
                  aria-label="Back"
                >
                  <ChevronLeft className="h-5 w-5" aria-hidden />
                </button>
                {title && (
                  <div className="min-w-0">
                    <h2
                      id="modal-title"
                      className="text-lg font-semibold capitalize leading-tight text-ink"
                    >
                      {title}
                    </h2>
                    {subtitle ? (
                      <p className="text-sm text-ink-2">{subtitle}</p>
                    ) : null}
                  </div>
                )}
              </div>
              {showCloseButton && (
                <button
                  type="button"
                  onClick={onClose}
                  className="shrink-0 rounded-lg p-2 text-ink-2 transition-colors hover:bg-canvas-2"
                  aria-label="Close dialog"
                >
                  <X className="h-5 w-5" strokeWidth={1.75} aria-hidden />
                </button>
              )}
            </div>
          )}

          <div
            className={clsx(
              'min-h-0 flex-1 overflow-y-auto bg-white p-4',
              contentClassName
            )}
          >
            {children}
          </div>
        </div>
      </div>
    )
  }

  const tone = {
    default: 'bg-accent-soft text-accent',
    accent: 'bg-accent-soft text-accent',
    danger: 'bg-rose-soft text-rose-ink',
    ai: 'bg-canvas text-accent',
  }[variant] || 'bg-accent-soft text-accent'
  const hasIcon = Boolean(Icon) || variant === 'ai'

  return (
    <div
      className={clsx(
        'fixed inset-0 z-50 flex items-end justify-center overflow-hidden sm:items-center sm:p-6',
        leaving && 'fudge-leave'
      )}
      role="dialog"
      aria-modal="true"
      aria-labelledby={title ? titleId : undefined}
      aria-describedby={subtitleText ? descId : undefined}
      onKeyDown={handleKeyDown}
    >
      {/* Backdrop */}
      <div
        className="fudge-fade fixed inset-0 bg-ink/40 backdrop-blur-[2px]"
        onClick={closeOnBackdrop ? onClose : undefined}
        aria-hidden="true"
      />

      {/* Panel: a centred card on desktop, a bottom sheet on phones */}
      <div
        ref={panelRef}
        tabIndex={-1}
        className={clsx(
          'fudge-pop relative flex w-full max-h-[92vh] flex-col overflow-hidden outline-none sm:max-h-[calc(100vh-2rem)]',
          'rounded-t-card bg-white shadow-[0_24px_64px_-16px_rgba(21,20,15,0.3)] sm:rounded-card',
          sizes[size],
          className
        )}
        {...props}
      >
        <div className="mx-auto mt-2 h-1 w-10 shrink-0 rounded-full bg-line sm:hidden" aria-hidden="true" />
        {(title || showCloseButton) && (
          <div
            className={clsx(
              'flex shrink-0 items-start gap-4 px-6 pt-5 pb-4 sm:pt-6',
              scrolled && 'border-b border-line',
              title ? 'justify-between' : 'justify-end'
            )}
          >
            {title && (
              <div className="flex min-w-0 items-start gap-3 pr-2">
                {hasIcon ? (
                  <span className={clsx('grid h-10 w-10 shrink-0 place-items-center rounded-ctl', tone)}>
                    {variant === 'ai' ? <NexaOrb size="sm" /> : <Icon className="h-5 w-5" aria-hidden />}
                  </span>
                ) : null}
                <div className="min-w-0">
                  <h3 id={titleId} className="text-xl font-semibold leading-tight tracking-tight text-ink">
                    {title}
                  </h3>
                  {subtitleText ? (
                    <p id={descId} className="mt-1 text-sm text-ink-2">
                      {subtitleText}
                    </p>
                  ) : null}
                </div>
              </div>
            )}
            {showCloseButton && (
              <button
                type="button"
                onClick={onClose}
                className="-mr-1 shrink-0 rounded-full p-2 text-ink-2 transition-colors hover:bg-canvas hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/25"
                aria-label="Close dialog"
              >
                <X className="h-4 w-4" strokeWidth={1.75} aria-hidden />
              </button>
            )}
          </div>
        )}

        <div
          ref={bodyRef}
          onScroll={(e) => setScrolled(e.currentTarget.scrollTop > 2)}
          className={clsx('min-h-0 flex-1 overflow-y-auto px-6 pb-6 pt-2', contentClassName)}
        >
          {children}
        </div>
      </div>
    </div>
  )
}

/** Tinted action bar for the bottom of a modal body: secondary on the left of the primary, right-aligned. */
function ModalFooter({ className, children }) {
  return (
    <div
      className={clsx(
        '-mx-6 -mb-6 mt-6 flex flex-col-reverse gap-3 bg-canvas px-6 py-4 sm:flex-row sm:items-center sm:justify-end [&>*]:w-full sm:[&>*]:w-auto',
        className
      )}
    >
      {children}
    </div>
  )
}

const CALLOUT_TONES = {
  info: { box: 'bg-sky-soft text-sky-ink', icon: Info },
  success: { box: 'bg-sage text-sage-ink', icon: CheckCircle2 },
  warning: { box: 'bg-sand-soft text-sand-ink', icon: AlertTriangle },
  danger: { box: 'bg-rose-soft text-rose-ink', icon: XCircle },
}

/** One note inside a modal. Normal weight text, a small icon, one tone. */
function ModalCallout({ tone = 'info', className, children }) {
  const { box, icon: ToneIcon } = CALLOUT_TONES[tone] || CALLOUT_TONES.info
  return (
    <div className={clsx('flex items-start gap-2.5 rounded-ctl px-3.5 py-3 text-sm', box, className)} role="note">
      <ToneIcon className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
      <div className="min-w-0">{children}</div>
    </div>
  )
}

Modal.Footer = ModalFooter
Modal.Callout = ModalCallout

export default Modal
