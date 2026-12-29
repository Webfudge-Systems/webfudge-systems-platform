'use client'

import { clsx } from 'clsx'
import { ChevronLeft, X } from 'lucide-react'
import { useEffect, useRef } from 'react'
import { usePresence } from '../../hooks/useMotion'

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

  return (
    <div
      className={clsx(
        'fixed inset-0 z-50 flex items-center justify-center overflow-hidden p-4 sm:p-6',
        leaving && 'fudge-leave'
      )}
      role="dialog"
      aria-modal="true"
      aria-labelledby={title ? 'modal-title' : undefined}
    >
      {/* Backdrop */}
      <div
        className="fudge-fade fixed inset-0 bg-ink/40 backdrop-blur-[2px]"
        onClick={closeOnBackdrop ? onClose : undefined}
        aria-hidden="true"
      />

      {/* Panel */}
      <div
        className={clsx(
          'fudge-pop relative flex w-full max-h-[calc(100vh-2rem)] flex-col overflow-hidden rounded-card',
          'bg-canvas shadow-[0_24px_64px_-16px_rgba(21,20,15,0.25)]',
          sizes[size],
          className
        )}
        {...props}
      >
        {(title || showCloseButton) && (
          <div
            className={clsx(
              'flex shrink-0 items-start gap-4 px-8 pt-8 pb-5 border-b',
              'border-line',
              title ? 'justify-between' : 'justify-end'
            )}
          >
            {title && (
              <div className="min-w-0 pr-2">
                <h3
                  id="modal-title"
                  className={clsx(
                    'text-2xl font-semibold tracking-tight leading-tight',
                    'text-ink'
                  )}
                >
                  {title}
                </h3>
                {subtitle ? (
                  <p
                    className={clsx(
                      'mt-1.5 text-sm',
                      'text-ink-2'
                    )}
                  >
                    {subtitle}
                  </p>
                ) : null}
              </div>
            )}
            {showCloseButton && (
              <button
                type="button"
                onClick={onClose}
                className={clsx(
                  'shrink-0 p-2 rounded-full transition-colors',
                  'text-ink-2 hover:text-ink bg-white hover:bg-canvas-2',
                  title ? '-mr-1 -mt-0.5' : '-mr-1'
                )}
                aria-label="Close dialog"
              >
                <X className="w-4 h-4" strokeWidth={1.75} aria-hidden />
              </button>
            )}
          </div>
        )}

        <div
          className={clsx(
            'min-h-0 flex-1 overflow-y-auto px-8 pb-8 pt-6',
            contentClassName
          )}
        >
          {children}
        </div>
      </div>
    </div>
  )
}

export default Modal
