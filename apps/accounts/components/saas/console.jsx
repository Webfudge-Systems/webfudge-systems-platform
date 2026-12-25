'use client'

/**
 * SaaS account screens (Home, Apps & billing, invoices, profile) drawn with the same building blocks
 * as the internal Accounts console: the sidebar shell, AccountsPageHeader and @webfudge/ui cards.
 * Props mirror ./ui so pages can switch between the two without other changes.
 */

import { AlertCircle, CheckCircle2, Info } from 'lucide-react'
import { Badge as UiBadge, Button as UiButton, Card as UiCard } from '@webfudge/ui'
import AccountsPageHeader from '../AccountsPageHeader'
import { Spinner } from './ui'

export { AppIcon, Modal, PasswordInput, Spinner, TextInput } from './ui'

const cx = (...c) => c.filter(Boolean).join(' ')

/** Page frame used by every Accounts screen: cream canvas (from the shell) with the shared header, same spacing as CRM/PM/Connect. */
export function PageFrame({ title, subtitle, breadcrumb, actions, children, showBack }) {
  return (
    <div className="space-y-6 p-4 md:p-6 min-h-full">
      <AccountsPageHeader title={title} subtitle={subtitle} breadcrumb={breadcrumb} showSearch showBack={showBack} />
      {actions ? <div className="flex flex-wrap items-center justify-end gap-2">{actions}</div> : null}
      {children}
    </div>
  )
}

const BUTTON_VARIANT = { primary: 'primary', dark: 'primary', outline: 'secondary', ghost: 'ghost', danger: 'danger' }

/** Thin adapter over the shared Button (keeps the `loading` prop and the old variant names the SaaS screens use). */
export function Button({ variant = 'primary', size = 'md', loading = false, className, children, disabled, ...props }) {
  return (
    <UiButton
      variant={BUTTON_VARIANT[variant] || 'primary'}
      size={size}
      rounded="pill"
      className={cx('gap-2', className)}
      disabled={disabled || loading}
      {...props}
    >
      {loading && <Spinner className="h-4 w-4" />}
      {children}
    </UiButton>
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
