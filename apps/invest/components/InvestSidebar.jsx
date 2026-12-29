'use client'

import { useMemo, useState } from 'react'
import { createPortal } from 'react-dom'
import Link from 'next/link'
import Image from 'next/image'
import { usePathname } from 'next/navigation'
import { SidebarProductBranding, ListSkeleton } from '@webfudge/ui'
import {
  LayoutDashboard,
  Briefcase,
  ArrowLeftRight,
  CalendarClock,
  PanelLeftClose,
  Plus,
  ChevronRight,
  ChevronDown,
  ChevronUp,
  RefreshCw,
  Target,
  ShieldCheck,
} from 'lucide-react'
import { INVEST_SITE } from '../lib/site'
import { KIND_COLORS, formatPct } from '../lib/format'
import { useInvest } from './InvestDataProvider'
import TransactionModal from './TransactionModal'
import SipModal from './SipModal'

const NAV = [
  { id: 'dashboard', label: 'Portfolio', icon: LayoutDashboard, href: '/' },
  { id: 'holdings', label: 'Holdings', icon: Briefcase, href: '/holdings' },
  { id: 'transactions', label: 'Transactions', icon: ArrowLeftRight, href: '/transactions' },
  { id: 'sips', label: 'SIPs', icon: CalendarClock, href: '/sips' },
]

export default function InvestSidebar({ collapsed = false, onToggle }) {
  const pathname = usePathname()
  const { portfolio, loading, refreshPrices, refreshing } = useInvest()
  const [showAll, setShowAll] = useState(false)
  const [modal, setModal] = useState(null) // 'tx' | 'sip'

  const isActive = (href) => (href === '/' ? pathname === '/' : pathname.startsWith(href))

  const holdings = useMemo(
    () => portfolio.holdings.filter((h) => h.isOpen).sort((a, b) => b.currentValue - a.currentValue),
    [portfolio.holdings]
  )
  const shown = showAll ? holdings : holdings.slice(0, 5)

  const navRowClass = (active) =>
    `fudge-press group flex w-full items-center rounded-full text-sm font-medium transition-colors ${
      collapsed ? 'h-11 w-11 justify-center' : 'gap-3 px-3 py-2.5'
    } ${active ? 'bg-canvas text-ink' : 'text-ink-2 hover:bg-canvas/70 hover:text-ink'}`
  const navIconClass = (active) =>
    `h-[18px] w-[18px] shrink-0 transition-transform duration-150 ease-out group-hover:scale-110 ${active ? 'text-accent' : 'text-ink-2 group-hover:text-ink'}`
  const groupLabel = (text, action) =>
    !collapsed && (
      <div className="flex items-center justify-between px-3 pb-1.5 pt-5">
        <p className="text-[11px] font-medium text-ink-3">{text}</p>
        {action}
      </div>
    )

  const tools = [
    { label: 'Add transaction', icon: Plus, onClick: () => setModal('tx') },
    { label: 'New SIP', icon: CalendarClock, onClick: () => setModal('sip') },
  ]

  return (
    <div
      className={`${collapsed ? 'w-16' : 'w-64'} h-full min-h-0 bg-white border-r border-line flex flex-col overflow-hidden transition-[width] duration-300 flex-shrink-0`}
    >
      <div className="shrink-0 px-4 pt-4 pb-3">
        <div className={`flex gap-2 ${collapsed ? 'flex-col items-center' : 'items-center justify-between'}`}>
          <Link href="/" className={collapsed ? 'flex shrink-0' : 'flex min-w-0 flex-1 items-center gap-2.5'} aria-label={`${INVEST_SITE.name} home`}>
            <Image
              src={INVEST_SITE.logoPath}
              alt={INVEST_SITE.brandName}
              width={collapsed ? 32 : 44}
              height={collapsed ? 32 : 44}
              className={collapsed ? 'h-8 w-8 object-contain' : 'h-11 w-11 shrink-0 object-contain'}
              priority
            />
            {!collapsed ? <SidebarProductBranding productName={INVEST_SITE.name} companyName={INVEST_SITE.brandName} /> : null}
          </Link>
          <button type="button" onClick={onToggle} className="grid h-9 w-9 shrink-0 place-items-center rounded-full border border-line bg-white transition-colors hover:bg-canvas" aria-label="Hide sidebar">
            <PanelLeftClose className="w-5 h-5 text-brand-foreground" strokeWidth={1.75} />
          </button>
        </div>
        {!collapsed ? <div className="mt-3 h-px w-full bg-line" aria-hidden /> : null}
      </div>

      <div className="flex-1 min-h-0 overflow-y-auto overflow-x-hidden px-3 pb-4">
        {groupLabel('Navigate')}
        <nav className="space-y-0.5">
          {NAV.map((item) => {
            const Icon = item.icon
            const active = isActive(item.href)
            return (
              <Link
                key={item.id}
                href={item.href}
                aria-current={active ? 'page' : undefined}
                title={collapsed ? item.label : undefined}
                className={navRowClass(active)}
              >
                <Icon className={navIconClass(active)} strokeWidth={1.75} />
                {!collapsed && <span className="flex-1 truncate">{item.label}</span>}
              </Link>
            )
          })}
        </nav>

        {!collapsed && (
          <>
            {groupLabel(
              'Open holdings',
              <button
                type="button"
                onClick={() => setModal('tx')}
                className="grid h-6 w-6 place-items-center rounded-full text-ink-2 transition-colors hover:bg-canvas hover:text-ink"
                title="Add transaction"
                aria-label="Add transaction"
              >
                <Plus className="h-3.5 w-3.5" strokeWidth={2} />
              </button>
            )}
            {loading ? (
              <ListSkeleton rows={3} className="px-2" />
            ) : holdings.length === 0 ? (
              <p className="px-3 py-2 text-xs text-ink-3">No holdings yet</p>
            ) : (
              <div className="space-y-0.5">
                {shown.map((h) => {
                  const active = pathname === `/holdings/${h.id}`
                  const pct = h.unrealisedPct
                  return (
                    <Link key={h.id} href={`/holdings/${h.id}`} className={navRowClass(active)}>
                      <span
                        className="grid h-[18px] w-[18px] shrink-0 place-items-center rounded-full text-[10px] font-semibold text-white"
                        style={{ background: KIND_COLORS[h.instrument.kind] || KIND_COLORS.other }}
                        aria-hidden
                      >
                        {(h.instrument.symbol || h.instrument.name || '?').charAt(0).toUpperCase()}
                      </span>
                      <span className="min-w-0 flex-1 truncate">{h.instrument.symbol || h.instrument.name}</span>
                      <span className={`text-[11px] tabular-nums ${pct > 0 ? 'text-sage-ink' : pct < 0 ? 'text-rose-ink' : 'text-ink-3'}`}>
                        {pct == null ? '—' : `${pct > 0 ? '+' : ''}${formatPct(pct)}`}
                      </span>
                    </Link>
                  )
                })}
                {holdings.length > 5 ? (
                  <button
                    type="button"
                    onClick={() => setShowAll((v) => !v)}
                    className="flex w-full items-center gap-3 rounded-full px-3 py-2 text-xs font-medium text-ink-3 transition-colors hover:bg-canvas/70 hover:text-ink"
                  >
                    {showAll ? 'Show less' : `Show all ${holdings.length}`}
                  </button>
                ) : null}
                <Link
                  href="/holdings"
                  className="flex w-full items-center gap-3 rounded-full px-3 py-2 text-xs font-medium text-accent transition-colors hover:bg-canvas/70"
                >
                  All holdings
                  <ChevronRight className="ml-auto h-3.5 w-3.5" />
                </Link>
              </div>
            )}

            {groupLabel('Tools')}
            <div className="space-y-0.5">
              {tools.map((item) => {
                const Icon = item.icon
                return (
                  <button type="button" key={item.label} onClick={item.onClick} className={navRowClass(false)}>
                    <Icon className={navIconClass(false)} strokeWidth={1.75} />
                    <span className="flex-1 truncate text-left">{item.label}</span>
                  </button>
                )
              })}
              <button
                type="button"
                onClick={() => refreshPrices(true)}
                disabled={refreshing}
                className={`${navRowClass(false)} disabled:opacity-60`}
              >
                <RefreshCw className={`${navIconClass(false)} ${refreshing ? 'fudge-spin' : ''}`} strokeWidth={1.75} />
                <span className="flex-1 truncate text-left">{refreshing ? 'Refreshing prices…' : 'Refresh prices'}</span>
              </button>
            </div>
            <p className="mt-4 flex items-center gap-1.5 px-3 text-[11px] text-ink-3">
              <ShieldCheck className="h-3.5 w-3.5" /> Internal only · finance access list
            </p>
          </>
        )}
      </div>
      {/* Portaled: the sidebar's backdrop-blur would otherwise trap the fixed-position modal. */}
      {modal && typeof document !== 'undefined'
        ? createPortal(
            modal === 'tx' ? <TransactionModal isOpen onClose={() => setModal(null)} /> : <SipModal isOpen onClose={() => setModal(null)} />,
            document.body
          )
        : null}
    </div>
  )
}
