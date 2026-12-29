'use client'

import { useState } from 'react'
import Link from 'next/link'
import Image from 'next/image'
import { usePathname } from 'next/navigation'
import { useAuth } from '@webfudge/auth'
import { getAppUrl } from '@webfudge/utils'
import { ChevronLeft, ChevronRight, ChevronsUpDown, LayoutGrid, LogOut, PanelLeftClose, X } from 'lucide-react'
import { CONNECT_SITE } from '../lib/site'
import { ROLE_LABEL, connectCan } from '../lib/roles'
import { useConnectRole } from '../lib/useConnectRole'
import { NAV, SETTINGS_ROW } from './nav'

const menu = 'fudge-pop absolute left-3 right-3 z-20 rounded-ctl bg-white py-1 text-ink shadow-[0_16px_40px_-12px_rgba(0,0,0,0.45)]'
const menuItem = 'flex w-full items-center gap-2 px-3 py-2 text-left text-sm hover:bg-canvas'

/** Black sidebar (Connect's one visual difference from Grow and Projects) with a right-hand section panel. */
export default function ConnectSidebar({ onToggle }) {
  const pathname = usePathname()
  const { user, organizations, currentOrg, switchOrg, logout } = useAuth()
  const { role } = useConnectRole()
  const [section, setSection] = useState(null)
  const [orgOpen, setOrgOpen] = useState(false)
  const [profileOpen, setProfileOpen] = useState(false)
  const name = [user?.firstName, user?.lastName].filter(Boolean).join(' ') || user?.email || 'Account'

  const can = (item) => connectCan(role, item.area)
  const rows = [...NAV.map((n) => (n.children ? { ...n, children: n.children.filter(can) } : n)), SETTINGS_ROW].filter((n) =>
    n.children ? n.children.length : can(n)
  )

  // The most specific link wins, so /settings/ai-agent lights up Automation, not Settings.
  const links = rows.flatMap((n) => (n.children ? n.children.map((c) => ({ href: c.href, id: n.id })) : [{ href: n.href, id: n.id }]))
  const current = links
    .filter((l) => (l.href === '/' ? pathname === '/' : pathname === l.href || pathname.startsWith(`${l.href}/`)))
    .sort((a, b) => b.href.length - a.href.length)[0]

  const open = rows.find((n) => n.id === section)
  const rowClass = (active) =>
    `fudge-press group flex w-full items-center gap-3 rounded-full px-3 py-2.5 text-sm font-medium transition-colors ${
      active ? 'bg-white/10 text-white' : 'text-white/60 hover:bg-white/5 hover:text-white'
    }`

  return (
    <>
      <aside className="flex h-full min-h-0 w-64 shrink-0 flex-col bg-ink">
        <div className="flex items-center justify-between gap-2 px-4 pb-2 pt-5">
          <Link href="/" aria-label={`${CONNECT_SITE.name} home`} className="flex min-w-0 items-center gap-2.5">
            <Image src={CONNECT_SITE.logoPath} alt={CONNECT_SITE.brandName} width={40} height={40} className="h-10 w-10 shrink-0 rounded-ctl" priority />
            <span className="min-w-0">
                <span className="block truncate text-lg font-bold leading-tight tracking-tight text-white">{CONNECT_SITE.name}</span>
                <span className="block truncate text-xs text-white/50">{CONNECT_SITE.brandName}</span>
              </span>
          </Link>
          {onToggle && (
            <button type="button" onClick={onToggle} aria-label="Toggle sidebar" className="grid h-9 w-9 shrink-0 place-items-center rounded-full text-white/60 hover:bg-white/10 hover:text-white">
              <PanelLeftClose className="h-[18px] w-[18px]" />
            </button>
          )}
        </div>

        <div className="relative px-3 pt-2">
          <button type="button" onClick={() => setOrgOpen((v) => !v)} aria-expanded={orgOpen} className="flex w-full items-center justify-between gap-2 rounded-full bg-white/5 px-3.5 py-2.5 text-left text-sm text-white hover:bg-white/10">
            <span className="truncate">{currentOrg?.name || 'Organization'}</span>
            <ChevronsUpDown className="h-4 w-4 shrink-0 text-white/40" />
          </button>
          {orgOpen && (
            <ul className={`${menu} mt-1 origin-top`}>
              {(organizations || []).map((o) => (
                <li key={o.id}>
                  <button type="button" onClick={() => { switchOrg(o.id); setOrgOpen(false); window.location.reload() }} className={`${menuItem} ${o.id === currentOrg?.id ? 'font-semibold' : ''}`}>
                    {o.name}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>

        <nav aria-label="Connect" className="min-h-0 flex-1 space-y-0.5 overflow-y-auto px-3 pt-4">
          {rows.map((n) => {
            const active = current?.id === n.id
            const content = (
              <>
                <n.icon className={`h-[18px] w-[18px] shrink-0 transition-transform duration-150 ease-out group-hover:scale-110 ${active ? 'text-accent' : ''}`} strokeWidth={1.75} />
                <span className="flex-1 truncate text-left">{n.label}</span>
                {n.children && <ChevronRight className="h-4 w-4 text-white/30 transition-transform duration-150 ease-out group-hover:translate-x-0.5" />}
              </>
            )
            return n.children ? (
              <button key={n.id} type="button" aria-expanded={section === n.id} onClick={() => setSection(n.id)} className={rowClass(active)}>
                {content}
              </button>
            ) : (
              <Link key={n.id} href={n.href} aria-current={active ? 'page' : undefined} className={rowClass(active)}>
                {content}
              </Link>
            )
          })}
        </nav>

        <div className="relative border-t border-white/10 p-3">
          {profileOpen && (
            <div className={`${menu} bottom-full mb-1 origin-bottom`}>
              <a href={getAppUrl('accounts')} className={menuItem}><LayoutGrid className="h-4 w-4" />All apps</a>
              <button type="button" onClick={() => { logout(); window.location.assign(`${getAppUrl('accounts')}/login`) }} className={menuItem}>
                <LogOut className="h-4 w-4" />Sign out
              </button>
            </div>
          )}
          <button type="button" onClick={() => setProfileOpen((v) => !v)} aria-expanded={profileOpen} className="flex w-full items-center gap-3 rounded-full px-2 py-2 text-left hover:bg-white/5">
            <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-accent text-xs font-semibold text-white">{name[0]?.toUpperCase()}</span>
            <span className="min-w-0">
                <span className="block truncate text-sm font-medium text-white">{name}</span>
                <span className="block text-xs text-white/50">{ROLE_LABEL[role] || ''}</span>
              </span>
          </button>
        </div>
      </aside>

      {open?.children && <SectionPanel section={open} currentHref={current?.href} onClose={() => setSection(null)} />}
    </>
  )
}

function SectionPanel({ section, currentHref, onClose }) {
  const round = 'grid h-9 w-9 place-items-center rounded-full bg-canvas text-ink-2 hover:text-ink'
  return (
    <div onKeyDown={(e) => e.key === 'Escape' && onClose()}>
      <div className="fudge-fade fixed inset-0 z-50 bg-ink/20" onClick={onClose} />
      <div role="dialog" aria-label={section.label} className="fudge-panel fixed bottom-4 right-4 top-4 z-[60] w-80 overflow-hidden rounded-card bg-white shadow-card">
        <div className="flex items-center justify-between px-5 pb-3 pt-5">
          <div className="flex items-center gap-3">
            <button type="button" onClick={onClose} className={round} aria-label="Back" autoFocus><ChevronLeft className="h-[18px] w-[18px]" /></button>
            <div>
              <h2 className="text-base font-semibold text-ink">{section.label}</h2>
              <p className="text-xs text-ink-3">Navigation</p>
            </div>
          </div>
          <button type="button" onClick={onClose} className={round} aria-label="Close"><X className="h-[18px] w-[18px]" /></button>
        </div>
        <nav data-entering="" className="fudge-rows space-y-0.5 px-3 pb-4">
          {section.children.map((c, i) => (
            <Link key={c.href} href={c.href} onClick={onClose} style={{ '--i': i }} className={`fudge-press group flex items-center gap-3 rounded-full px-3.5 py-2.5 text-sm font-medium ${currentHref === c.href ? 'bg-canvas text-ink' : 'text-ink-2 hover:bg-canvas/70 hover:text-ink'}`}>
              <c.icon className={`h-[18px] w-[18px] transition-transform duration-150 ease-out group-hover:scale-110 ${currentHref === c.href ? 'text-accent' : ''}`} strokeWidth={1.75} />
              {c.label}
            </Link>
          ))}
        </nav>
      </div>
    </div>
  )
}
