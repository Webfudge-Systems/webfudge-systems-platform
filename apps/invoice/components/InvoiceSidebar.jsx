'use client'

import { usePathname } from 'next/navigation'
import { useAuth } from '@webfudge/auth'
import { Select, SidebarBrandHeader, SidebarGroupLabel, SidebarNavRow, SidebarShell } from '@webfudge/ui'
import { BarChart3, CreditCard, FileText, Home, Package, Repeat, Settings, Users } from 'lucide-react'
import { INVOICE_SITE } from '../lib/site'
import { invoiceCan } from '../lib/roles'
import { useInvoiceRole } from '../lib/useInvoiceRole'

const MAIN = [
  { label: 'Home', href: '/', icon: Home, area: 'invoices' },
  { label: 'Invoices', href: '/invoices', icon: FileText, area: 'invoices' },
  { label: 'Recurring', href: '/recurring', icon: Repeat, area: 'invoices' },
  { label: 'Payments', href: '/payments', icon: CreditCard, area: 'payments' },
  { label: 'Customers', href: '/customers', icon: Users, area: 'customers' },
  { label: 'Items', href: '/items', icon: Package, area: 'items' },
]
const SYSTEM = [
  { label: 'Reports', href: '/reports', icon: BarChart3, area: 'reports' },
  { label: 'Settings', href: '/settings', icon: Settings, area: 'settings' },
]

/** Same parts and grouping as Grow's sidebar. People in one organization never see the switcher. */
export default function InvoiceSidebar({ collapsed = false, onToggle }) {
  const pathname = usePathname()
  const { organizations, currentOrg, switchOrg } = useAuth()
  const { role } = useInvoiceRole()
  const shown = (rows) => rows.filter((n) => invoiceCan(role, n.area))
  const system = shown(SYSTEM)
  const renderRow = ({ label, href, icon }) => (
    <SidebarNavRow key={href} label={label} icon={icon} href={href} active={pathname === href || (href !== '/' && pathname.startsWith(`${href}/`))} collapsed={collapsed} />
  )

  return (
    <SidebarShell collapsed={collapsed}>
      <SidebarBrandHeader logoPath={INVOICE_SITE.logoPath} productName={INVOICE_SITE.name} companyName={INVOICE_SITE.brandName} onToggle={onToggle} collapsed={collapsed} />

      <div className="min-h-0 flex-1 overflow-y-auto overflow-x-hidden px-3 pb-4">
        <nav className={`flex flex-col gap-0.5 pt-3 ${collapsed ? 'items-center' : ''}`} aria-label="Invoice">{shown(MAIN).map(renderRow)}</nav>
        {system.length ? (
          <>
            <SidebarGroupLabel collapsed={collapsed}>System</SidebarGroupLabel>
            <nav className={`flex flex-col gap-0.5 ${collapsed ? 'items-center pt-3' : ''}`} aria-label="System">{system.map(renderRow)}</nav>
          </>
        ) : null}
      </div>

      {!collapsed && organizations?.length > 1 ? (
        <div className="shrink-0 border-t border-line p-4">
          <Select
            label="Organization"
            value={String(currentOrg?.id ?? '')}
            onChange={(id) => {
              const org = organizations.find((o) => String(o.id) === String(id))
              if (!org || org.id === currentOrg?.id) return
              switchOrg(org.id)
              window.location.reload()
            }}
            options={organizations.map((o) => ({ value: String(o.id), label: o.name }))}
            allowEmpty={false}
            menuPortal
          />
        </div>
      ) : null}
    </SidebarShell>
  )
}
