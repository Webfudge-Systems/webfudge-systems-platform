'use client'

import { useState } from 'react'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { useAuth } from '@webfudge/auth'
import { getAppUrl } from '@webfudge/utils'
import { Home, Inbox, Users, FileText, Megaphone, Settings, Bot, Workflow, PanelLeftClose, ChevronsUpDown, Moon, Sun, LogOut, LayoutGrid, BarChart3, Wallet, PenLine, ShoppingBag } from 'lucide-react'
import { CONNECT_SITE } from '../lib/site'
import { ROLE_LABEL, connectCan } from '../lib/roles'
import { useConnectRole } from '../lib/useConnectRole'
import { useTheme } from '../lib/theme'

// Home (C1) and Inbox (C6) are built. The rest are placeholders and are marked, not linked.
const NAV = [
  { label: 'Home', href: '/', icon: Home, area: 'inbox' },
  { label: 'Inbox', href: '/inbox', icon: Inbox, area: 'inbox' },
  { label: 'Analytics', href: '/analytics', icon: BarChart3, area: 'analytics' },
  { label: 'Contacts', icon: Users, area: 'contacts' },
  { label: 'Templates', href: '/templates', icon: FileText, area: 'templates' },
  { label: 'Catalog & orders', href: '/catalog', icon: ShoppingBag, area: 'inbox' }, // C16
  { label: 'Chatbot flows', href: '/flows', icon: Workflow, area: 'templates' },
  { label: 'Broadcasts', href: '/campaigns', icon: Megaphone, area: 'campaigns' }, // C8
  { label: 'Campaign writer', href: '/campaigns/writer', icon: PenLine, area: 'campaigns' }, // C15
  { label: 'Billing & wallet', href: '/settings/billing', icon: Wallet, area: 'settings' },
  { label: 'Settings', href: '/settings/website-chat', icon: Settings, area: 'settings' },
  { label: 'Settings', href: '/settings', icon: Settings, area: 'settings' },
  { label: 'AI agent', href: '/settings/ai-agent', icon: Bot, area: 'settings' },
  { label: 'CRM sync', href: '/settings/crm-sync', icon: Settings, area: 'settings' },
  { label: 'Channels', href: '/settings/channels', icon: Settings, area: 'settings' },
  { label: 'WhatsApp number', href: '/settings/whatsapp', icon: Settings, area: 'settings' }, // C4
  { label: 'Email & SMS', href: '/settings/email-sms', icon: Settings, area: 'settings' }, // C12
]

export default function ConnectSidebar({ collapsed = false, onToggle }) {
  const pathname = usePathname()
  const { user, organizations, currentOrg, switchOrg, logout } = useAuth()
  const { role } = useConnectRole()
  const { dark, toggle } = useTheme()
  const [orgOpen, setOrgOpen] = useState(false)
  const [profileOpen, setProfileOpen] = useState(false)
  const name = [user?.firstName, user?.lastName].filter(Boolean).join(' ') || user?.email || 'Account'

  return (
    <aside className={`flex h-full shrink-0 flex-col border-r border-line bg-canvas dark:border-neutral-800 dark:bg-neutral-900 ${collapsed ? 'w-16' : 'w-64'}`}>
      <div className="flex items-center justify-between px-4 py-4">
        <span className="text-[15px] font-semibold text-ink dark:text-neutral-100">{collapsed ? 'C' : CONNECT_SITE.name}</span>
        {onToggle && (
          <button onClick={onToggle} aria-label="Toggle sidebar" className="rounded p-1 text-ink-2 hover:bg-canvas-2 dark:text-neutral-400 dark:hover:bg-neutral-800">
            <PanelLeftClose className="h-4 w-4" />
          </button>
        )}
      </div>

      <div className="relative px-3">
        <button onClick={() => setOrgOpen((v) => !v)} className="flex w-full items-center justify-between rounded-card border border-line bg-white px-3 py-2 text-left text-sm dark:border-neutral-800 dark:bg-neutral-950">
          <span className="truncate">{collapsed ? (currentOrg?.name || 'O')[0] : currentOrg?.name || 'Organization'}</span>
          {!collapsed && <ChevronsUpDown className="h-4 w-4 text-ink-3" />}
        </button>
        {orgOpen && (
          <ul className="absolute left-3 right-3 z-20 mt-1 rounded-lg border border-line bg-white py-1 shadow-card dark:border-neutral-800 dark:bg-neutral-900">
            {(organizations || []).map((o) => (
              <li key={o.id}>
                <button onClick={() => { switchOrg(o.id); setOrgOpen(false); window.location.reload() }} className={`w-full px-3 py-2 text-left text-sm hover:bg-canvas dark:hover:bg-neutral-800 ${o.id === currentOrg?.id ? 'font-semibold' : ''}`}>
                  {o.name}
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>

      <nav className="mt-4 flex-1 space-y-1 px-3" aria-label="Connect">
        {NAV.filter((n) => connectCan(role, n.area)).map(({ label, href, icon: Icon }) => {
          const base = `flex items-center gap-3 rounded-full text-sm ${collapsed ? 'mx-auto h-11 w-11 justify-center' : 'px-3 py-2.5'}`
          if (!href) {
            return (
              <div key={label} aria-disabled="true" className={`${base} cursor-not-allowed text-ink-3 dark:text-neutral-600`}>
                <Icon className="h-4 w-4 shrink-0" />
                {!collapsed && <><span className="flex-1">{label}</span><span className="rounded-full bg-canvas-2 px-2 py-0.5 text-[10px] font-medium dark:bg-neutral-800">Soon</span></>}
              </div>
            )
          }
          const active = href === '/' ? pathname === '/' : pathname.startsWith(href)
          return (
            <Link key={label} href={href} className={`${base} ${active ? 'bg-canvas font-medium text-ink dark:bg-neutral-800 dark:text-white' : 'text-ink-2 hover:bg-canvas/70 hover:text-ink dark:text-neutral-300 dark:hover:bg-neutral-800'}`}>
              <Icon className={`h-[18px] w-[18px] shrink-0 ${active ? 'text-accent' : ''}`} strokeWidth={1.75} />
              {!collapsed && label}
            </Link>
          )
        })}
      </nav>

      <div className="relative border-t border-line p-3 dark:border-neutral-800">
        {profileOpen && (
          <div className="absolute bottom-full left-3 right-3 mb-1 rounded-lg border border-line bg-white py-1 shadow-card dark:border-neutral-800 dark:bg-neutral-900">
            <a href={getAppUrl('accounts')} className="flex items-center gap-2 px-3 py-2 text-sm hover:bg-canvas dark:hover:bg-neutral-800"><LayoutGrid className="h-4 w-4" />All apps</a>
            <button onClick={toggle} className="flex w-full items-center gap-2 px-3 py-2 text-sm hover:bg-canvas dark:hover:bg-neutral-800">
              {dark ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}{dark ? 'Light mode' : 'Dark mode'}
            </button>
            <button onClick={() => { logout(); window.location.assign(`${getAppUrl('accounts')}/login`) }} className="flex w-full items-center gap-2 px-3 py-2 text-sm hover:bg-canvas dark:hover:bg-neutral-800"><LogOut className="h-4 w-4" />Sign out</button>
          </div>
        )}
        <button onClick={() => setProfileOpen((v) => !v)} className="flex w-full items-center gap-3 rounded-lg px-2 py-2 text-left hover:bg-canvas dark:hover:bg-neutral-800">
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-accent text-xs font-semibold text-white">{name[0]?.toUpperCase()}</span>
          {!collapsed && <span className="min-w-0"><span className="block truncate text-sm font-medium">{name}</span><span className="block text-xs text-ink-2 dark:text-neutral-400">{ROLE_LABEL[role] || ''}</span></span>}
        </button>
      </div>
    </aside>
  )
}
