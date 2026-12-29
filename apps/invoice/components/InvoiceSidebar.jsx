'use client'

import { useState } from 'react'
import { usePathname } from 'next/navigation'
import { useAuth } from '@webfudge/auth'
import { SidebarBrandHeader, SidebarGroupLabel, SidebarNavRow, SidebarShell } from '@webfudge/ui'
import { Home, FileText, Users, Package, CreditCard, BarChart3, Settings, Repeat, ChevronsUpDown } from 'lucide-react'
import { INVOICE_SITE } from '../lib/site'
import { invoiceCan } from '../lib/roles'
import { useInvoiceRole } from '../lib/useInvoiceRole'

const NAV = [
  { label: 'Home', href: '/', icon: Home, area: 'invoices' },
  { label: 'Invoices', href: '/invoices', icon: FileText, area: 'invoices' },
  { label: 'Recurring', href: '/recurring', icon: Repeat, area: 'invoices' },
  { label: 'Customers', href: '/customers', icon: Users, area: 'customers' },
  { label: 'Items', href: '/items', icon: Package, area: 'items' },
  { label: 'Payments', href: '/payments', icon: CreditCard, area: 'payments' },
]
const SYSTEM = [
  { label: 'Reports', href: '/reports', icon: BarChart3, area: 'reports' },
  { label: 'Settings', href: '/settings', icon: Settings, area: 'settings' },
]

const menu = 'absolute left-3 right-3 z-20 rounded-ctl bg-white py-1 shadow-[0_16px_40px_-12px_rgba(21,20,15,0.25)]'
const menuItem = 'flex w-full items-center gap-2 px-3 py-2 text-left text-sm text-ink hover:bg-canvas'

/** The standard Fudge OS sidebar (white, pill rows) from the shared parts, plus the org switcher and profile menu. */
export default function InvoiceSidebar({ collapsed = false, onToggle }) {
  const pathname = usePathname()
  const { organizations, currentOrg, switchOrg } = useAuth()
  const { role } = useInvoiceRole()
  const [orgOpen, setOrgOpen] = useState(false)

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

      <div className="min-h-0 flex-1 overflow-y-auto overflow-x-hidden px-3 pb-4">
        {[[null, NAV], ['System', SYSTEM]].map(([group, rows]) => {
          const visible = rows.filter((n) => invoiceCan(role, n.area))
          if (!visible.length) return null
          return (
            <div key={group || 'main'}>
              {group && <SidebarGroupLabel collapsed={collapsed}>{group}</SidebarGroupLabel>}
              <nav className={`flex flex-col gap-0.5 pt-3 ${collapsed ? 'items-center' : ''}`} aria-label={group || 'Invoice'}>
                {visible.map(({ label, href, icon }) => (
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
            </div>
          )
        })}
      </div>
    </SidebarShell>
  )
}
