'use client'

/**
 * SaaS account screens (Home, Apps & billing, invoices, profile) drawn with the same building blocks
 * as the internal Accounts console: the sidebar shell, AccountsPageHeader and @webfudge/ui cards.
 * Props mirror ./ui so pages can switch between the two without other changes.
 */

import { AlertCircle, CheckCircle2, Info } from 'lucide-react'
import { Badge as UiBadge, Card as UiCard } from '@webfudge/ui'
import AccountsPageHeader from '../AccountsPageHeader'
import { Spinner } from './ui'

export { AppIcon, Modal, PasswordInput, Spinner, TextInput } from './ui'

const cx = (...c) => c.filter(Boolean).join(' ')

/** Page frame used by every internal Accounts screen: padded white canvas with the shared header. */
export function PageFrame({ title, subtitle, breadcrumb, actions, children, showBack }) {
  return (
    <div className="p-4 space-y-4 bg-white min-h-full">
      <AccountsPageHeader title={title} subtitle={subtitle} breadcrumb={breadcrumb} showSearch showBack={showBack} />
      {actions ? <div className="flex flex-wrap items-center justify-end gap-2">{actions}</div> : null}
      {children}
    </div>
  )
}

const BUTTON = {
  primary: 'bg-accent text-white shadow-card hover:bg-accent',
  dark: 'bg-accent text-white shadow-card hover:bg-accent',
  outline: 'border border-line bg-white text-ink hover:bg-canvas',
  ghost: 'text-accent hover:bg-sand-soft',
  danger: 'border border-rose-soft bg-white text-rose-ink hover:bg-rose-soft',
}

export function Button({ variant = 'primary', size = 'md', loading = false, className, children, disabled, ...props }) {
  const sizes = { sm: 'min-h-[36px] px-3 text-sm', md: 'min-h-[40px] px-4 text-sm', lg: 'min-h-[44px] px-5 text-base' }
  return (
    <button
      className={cx(
        'inline-flex items-center justify-center gap-2 rounded-lg font-medium transition-colors focus:outline-none focus:ring-2 focus:ring-orange-500 focus:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50',
        BUTTON[variant] || BUTTON.primary,
        sizes[size],
        className
      )}
      disabled={disabled || loading}
      {...props}
    >
      {loading && <Spinner className="h-4 w-4" />}
      {children}
    </button>
  )
}

/** Same look as an internal <Card glass>. */
export function Card({ title, subtitle, actions, className, children }) {
  return (
    <UiCard glass title={title} subtitle={subtitle} actions={actions} className={className}>
      {children}
    </UiCard>
  )
}

const BADGE = { neutral: 'default', orange: 'orange', green: 'success', red: 'danger', blue: 'info', dark: 'gray' }

export function Badge({ tone = 'neutral', children }) {
  return (
    <UiBadge variant={BADGE[tone] || 'default'} size="sm">
      {children}
    </UiBadge>
  )
}

const ALERT = {
  error: ['border-rose-soft bg-rose-soft text-rose-ink', AlertCircle],
  success: ['border-sage bg-sage text-sage-ink', CheckCircle2],
  info: ['border-line bg-canvas text-ink-2', Info],
  warn: ['border-accent-soft bg-sand-soft text-orange-800', AlertCircle],
}

export function Alert({ tone = 'error', children, className }) {
  const [style, Icon] = ALERT[tone] || ALERT.error
  return (
    <div role={tone === 'error' ? 'alert' : 'status'} className={cx('flex gap-2.5 rounded-card border px-4 py-3 text-sm leading-relaxed', style, className)}>
      <Icon className="mt-0.5 h-4 w-4 flex-shrink-0" aria-hidden="true" />
      <div>{children}</div>
    </div>
  )
}

export function LoadingBlock() {
  return (
    <div className="flex justify-center py-20" role="status" aria-label="Loading">
      <Spinner className="h-6 w-6 text-accent" />
    </div>
  )
}
