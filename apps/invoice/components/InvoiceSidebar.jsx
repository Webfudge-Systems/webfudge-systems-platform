'use client'

import { useState } from 'react'
import { usePathname } from 'next/navigation'
import { useAuth } from '@webfudge/auth'
import { SidebarBrandHeader, SidebarNavRow, SidebarShell } from '@webfudge/ui'
import { getAppUrl } from '@webfudge/utils'
import { Home, FileText, Users, Package, CreditCard, BarChart3, Settings, Repeat, ChevronsUpDown, LogOut, LayoutGrid } from 'lucide-react'
import { INVOICE_SITE } from '../lib/site'
import { ROLE_LABEL, invoiceCan } from '../lib/roles'
import { useInvoiceRole } from '../lib/useInvoiceRole'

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

const menu = 'absolute left-3 right-3 z-20 rounded-card border border-line bg-white py-1 shadow-card'
const menuItem = 'flex w-full items-center gap-2 px-3 py-2 text-left text-sm text-ink hover:bg-canvas'

/** The standard Fudge OS sidebar (white, pill rows) from the shared parts, plus the org switcher and profile menu. */
export default function InvoiceSidebar({ collapsed = false, onToggle }) {
  const pathname = usePathname()
  const { user, organizations, currentOrg, switchOrg, logout } = useAuth()
  const { role } = useInvoiceRole()
  const [orgOpen, setOrgOpen] = useState(false)
  const [profileOpen, setProfileOpen] = useState(false)
  const name = [user?.firstName, user?.lastName].filter(Boolean).join(' ') || user?.email || 'Account'

  return (
    <SidebarShell collapsed={collapsed}>
      <SidebarBrandHeader
        logoPath={INVOICE_SITE.logoPath}
        productName={INVOICE_SITE.name}
        companyName={INVOICE_SITE.brandName}
        onToggle={onToggle}
        collapsed={collapsed}
      />

      <div className="relative px-4 pb-1 pt-2">
        <button
          type="button"
          onClick={() => setOrgOpen((v) => !v)}
          aria-expanded={orgOpen}
          className="flex w-full items-center justify-between gap-2 rounded-full bg-canvas px-3.5 py-2.5 text-left text-sm text-ink transition-colors hover:bg-canvas-2"
        >
          <span className="truncate">{collapsed ? (currentOrg?.name || 'O')[0] : currentOrg?.name || 'Organization'}</span>
          {!collapsed && <ChevronsUpDown className="h-4 w-4 shrink-0 text-ink-3" />}
        </button>
        {orgOpen && (
          <ul className={`${menu} mt-1`}>
            {(organizations || []).map((o) => (
              <li key={o.id}>
                <button
                  type="button"
                  onClick={() => {
                    switchOrg(o.id)
                    setOrgOpen(false)
                    window.location.reload()
                  }}
                  className={`${menuItem} ${o.id === currentOrg?.id ? 'font-semibold' : ''}`}
                >
                  {o.name}
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>

      <nav className="flex min-h-0 flex-1 flex-col gap-0.5 overflow-y-auto px-3 pb-4 pt-3" aria-label="Invoice">
        {NAV.filter((n) => invoiceCan(role, n.area)).map(({ label, href, icon }) => (
          <SidebarNavRow
            key={label}
            label={label}
            icon={icon}
            href={href}
            active={href === '/' ? pathname === '/' : pathname.startsWith(href)}
            collapsed={collapsed}
          />
        ))}
      </nav>

      <div className="relative border-t border-line p-3">
        {profileOpen && (
          <div className={`${menu} bottom-full mb-1`}>
            <a href={getAppUrl('accounts')} className={menuItem}>
              <LayoutGrid className="h-4 w-4" />
              All apps
            </a>
            <button
              type="button"
              onClick={() => {
                logout()
                window.location.assign(`${getAppUrl('accounts')}/login`)
              }}
              className={menuItem}
            >
              <LogOut className="h-4 w-4" />
              Sign out
            </button>
          </div>
        )}
        <button
          type="button"
          onClick={() => setProfileOpen((v) => !v)}
          aria-expanded={profileOpen}
          className="flex w-full items-center gap-3 rounded-full px-2 py-2 text-left transition-colors hover:bg-canvas"
        >
          <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-accent text-xs font-semibold text-white">{name[0]?.toUpperCase()}</span>
          {!collapsed && (
            <span className="min-w-0">
              <span className="block truncate text-sm font-medium text-ink">{name}</span>
              <span className="block text-xs text-ink-3">{ROLE_LABEL[role] || ''}</span>
            </span>
          )}
        </button>
      </div>
    </SidebarShell>
  )
}
