'use client'

import { useState } from 'react'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { useAuth } from '@webfudge/auth'
import { getAppUrl } from '@webfudge/utils'
import { Home, FileText, Users, Package, CreditCard, BarChart3, Settings, Repeat, PanelLeftClose, ChevronsUpDown, Moon, Sun, LogOut, LayoutGrid } from 'lucide-react'
import { INVOICE_SITE } from '../lib/site'
import { ROLE_LABEL, invoiceCan } from '../lib/roles'
import { useInvoiceRole } from '../lib/useInvoiceRole'
import { useTheme } from '../lib/theme'

const NAV = [
  { label: 'Home', href: '/', icon: Home, area: 'invoices' },
  { label: 'Invoices', href: '/invoices', icon: FileText, area: 'invoices' },
  { label: 'Recurring', href: '/recurring', icon: Repeat, area: 'invoices' },
  { label: 'Customers', href: '/customers', icon: Users, area: 'customers' },
  { label: 'Items', href: '/items', icon: Package, area: 'items' },
  { label: 'Payments', href: '/payments', icon: CreditCard, area: 'payments' },
  { label: 'Reports', href: '/reports', icon: BarChart3, area: 'reports' },
  { label: 'Settings', href: '/settings', icon: Settings, area: 'settings' },
]

export default function InvoiceSidebar({ collapsed = false, onToggle }) {
  const pathname = usePathname()
  const { user, organizations, currentOrg, switchOrg, logout } = useAuth()
  const { role } = useInvoiceRole()
  const { dark, toggle } = useTheme()
  const [orgOpen, setOrgOpen] = useState(false)
  const [profileOpen, setProfileOpen] = useState(false)
  const name = [user?.firstName, user?.lastName].filter(Boolean).join(' ') || user?.email || 'Account'

  return (
    <aside className={`flex h-full shrink-0 flex-col border-r border-line bg-white dark:border-neutral-800 dark:bg-neutral-900 ${collapsed ? 'w-16' : 'w-64'}`}>
      <div className="flex items-center justify-between px-4 py-4">
        <span className="text-[15px] font-semibold text-ink dark:text-neutral-100">{collapsed ? 'I' : INVOICE_SITE.name}</span>
        {onToggle && (
          <button onClick={onToggle} aria-label="Toggle sidebar" className="rounded p-1 text-ink-2 hover:bg-canvas-2 dark:text-ink-3 dark:hover:bg-neutral-800">
            <PanelLeftClose className="h-4 w-4" />
          </button>
        )}
      </div>

      <div className="relative px-3">
        <button onClick={() => setOrgOpen((v) => !v)} className="flex w-full items-center justify-between rounded-lg border border-line bg-white px-3 py-2 text-left text-sm dark:border-neutral-800 dark:bg-neutral-950">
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

      <nav className="mt-4 flex-1 space-y-1 px-3" aria-label="Invoice">
        {NAV.filter((n) => invoiceCan(role, n.area)).map(({ label, href, icon: Icon }) => {
          const base = 'flex items-center gap-3 rounded-lg px-3 py-2 text-sm'
          if (!href) {
            return (
              <div key={label} aria-disabled="true" className={`${base} cursor-not-allowed text-ink-3 dark:text-ink-2`}>
                <Icon className="h-4 w-4 shrink-0" />
                {!collapsed && <><span className="flex-1">{label}</span><span className="rounded-full bg-canvas-2 px-2 py-0.5 text-[10px] font-medium dark:bg-neutral-800">Soon</span></>}
              </div>
            )
          }
          const active = href === '/' ? pathname === '/' : pathname.startsWith(href)
          return (
            <Link key={label} href={href} className={`${base} ${active ? 'bg-canvas font-medium text-ink dark:bg-neutral-800 dark:text-white' : 'text-ink-2 hover:bg-canvas dark:text-ink-3 dark:hover:bg-neutral-800'}`}>
              <Icon className="h-4 w-4 shrink-0" />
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
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-sky-ink text-xs font-semibold text-white">{name[0]?.toUpperCase()}</span>
          {!collapsed && <span className="min-w-0"><span className="block truncate text-sm font-medium">{name}</span><span className="block text-xs text-ink-2 dark:text-ink-3">{ROLE_LABEL[role] || ''}</span></span>}
        </button>
      </div>
    </aside>
  )
}
