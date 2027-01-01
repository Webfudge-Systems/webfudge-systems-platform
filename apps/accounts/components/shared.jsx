'use client'

import Link from 'next/link'
import { ArrowRight } from 'lucide-react'
import { Badge, Button, InlineNotice, KPICard, KPICardsRowSkeleton } from '@webfudge/ui'
import AccountsPageHeader from './AccountsPageHeader'

/** Page shell shared by every Accounts screen: same spacing and header as Grow, Work, Connect and Invoice. */
export function Page({ children, ...header }) {
  return (
    <div className="space-y-6 p-4 md:p-6">
      <AccountsPageHeader showBack={false} hideBreadcrumb {...header} />
      {children}
    </div>
  )
}

/** Error or other line from a caught error or a message; draws nothing when there is neither. */
export function Notice({ tone = 'info', error, children, className }) {
  const body = error ? error.message || String(error) : children
  if (!body) return null
  return <InlineNotice tone={error ? 'error' : tone} className={className}>{body}</InlineNotice>
}

/** KPI cards: four in a row only where no number gets cut. Their outline shows until the numbers are known. */
export function KpiRow({ items, loading }) {
  if (loading) return <KPICardsRowSkeleton count={items.length} />
  return (
    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
      {items.map((k) => <KPICard key={k.title} {...k} />)}
    </div>
  )
}

/** The quiet "see all" link in the corner of a card. */
export function CardLink({ href, children }) {
  return (
    <Link href={href} className="group inline-flex items-center gap-1 whitespace-nowrap text-[13px] font-medium text-ink-2 transition-colors hover:text-ink">
      {children}
      <ArrowRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5" aria-hidden="true" />
    </Link>
  )
}

/** Logo of a Fudge OS app. */
export function AppIcon({ src, size = 40, className = '' }) {
  return (
    <span className={`inline-grid shrink-0 place-items-center rounded-ctl bg-canvas ${className}`} style={{ width: size, height: size }}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={src} alt="" width={Math.round(size * 0.7)} height={Math.round(size * 0.7)} />
    </span>
  )
}

/** A token that ran out signs the person out; anything else is for the page to show. */
export function signedOut(error) {
  const message = String(error?.message || '').toLowerCase()
  const out = ['http 401', 'unauthorized', 'missing or invalid credentials', 'token expired'].some((m) => message.includes(m))
  if (out) {
    for (const key of ['auth-token', 'current-org-id', 'auth-user']) localStorage.removeItem(key)
    window.location.href = '/login'
  }
  return out
}

/** Strapi answers with a bare list or { data: [] }. */
export const listOf = (response) => (Array.isArray(response) ? response : Array.isArray(response?.data) ? response.data : [])

const TONE = { orange: 'orange', green: 'success', red: 'danger', blue: 'info' }

/** State of an app, a payment or a person. */
export const Status = ({ tone, children }) => <Badge variant={TONE[tone] || 'default'} size="sm">{children}</Badge>

/** Shown while there are unsaved changes, so Save is never below the fold. */
export function SaveBar({ show, saving, onSave, onDiscard }) {
  if (!show) return null
  return (
    <div className="fudge-rise sticky bottom-4 z-10 flex flex-wrap items-center justify-between gap-3 rounded-card bg-white px-5 py-3 shadow-lg ring-1 ring-line">
      <p className="text-sm text-ink-2">You have unsaved changes.</p>
      <div className="flex items-center gap-2">
        <Button variant="secondary" rounded="pill" onClick={onDiscard} disabled={saving}>Discard</Button>
        <Button rounded="pill" loading={saving} onClick={onSave}>Save changes</Button>
      </div>
    </div>
  )
}
