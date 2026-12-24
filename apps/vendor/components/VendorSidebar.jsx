'use client'

import { useEffect, useState } from 'react'
import { usePathname, useSearchParams } from 'next/navigation'
import { SidebarBrandHeader, SidebarGroupLabel, SidebarNavRow, SidebarShell } from '@webfudge/ui'
import {
  LayoutDashboard,
  Building2,
  Repeat,
  Receipt,
  Users,
  PieChart,
  Boxes,
  Hourglass,
  AlertTriangle,
  Ban,
} from 'lucide-react'
import vendorApi from '../lib/api'
import { useVendorStaff } from './VendorStaffContext'
import { VENDOR_SITE } from '../lib/site'

const NAV = [
  { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard, href: '/' },
  { id: 'organizations', label: 'Organizations', icon: Building2, href: '/organizations' },
  { id: 'subscriptions', label: 'Subscriptions', icon: Repeat, href: '/subscriptions' },
  { id: 'billing', label: 'Billing', icon: Receipt, href: '/billing' },
  { id: 'users', label: 'Users', icon: Users, href: '/users' },
  { id: 'reports', label: 'Reports', icon: PieChart, href: '/reports' },
]

const TOOLS = [{ label: 'Apps & plans', icon: Boxes, href: '/apps' }]

/** The standard Fudge OS sidebar (white, pill rows) built from the shared parts, plus the staff "needs attention" counts. */
export default function VendorSidebar({ collapsed = false, onToggle }) {
  const pathname = usePathname()
  const searchParams = useSearchParams()
  const { status } = useVendorStaff()
  const [health, setHealth] = useState(null)

  useEffect(() => {
    if (status !== 'staff') return
    vendorApi
      .overview()
      .then((o) =>
        setHealth({
          trialsEnding: o.trialsEndingSoon?.length || 0,
          atRisk: o.kpis?.atRiskOrganizations || 0,
          suspended: o.stageCounts?.suspended || 0,
        })
      )
      .catch(() => setHealth(null))
  }, [status, pathname])

  const isActive = (href) => (href === '/' ? pathname === '/' : pathname.startsWith(href))

  const healthItems = [
    { label: 'Trials ending in 7 days', count: health?.trialsEnding || 0, icon: Hourglass, href: '/subscriptions?tab=ending' },
    { label: 'Organizations at risk', count: health?.atRisk || 0, icon: AlertTriangle, href: '/organizations?tab=at_risk' },
    { label: 'Suspended', count: health?.suspended || 0, icon: Ban, href: '/organizations?tab=suspended' },
  ]

  const healthActive = (href) => {
    const [path, query] = href.split('?')
    return pathname === path && searchParams.get('tab') === new URLSearchParams(query).get('tab')
  }

  return (
    <SidebarShell collapsed={collapsed}>
      <SidebarBrandHeader
        logoPath={VENDOR_SITE.logoPath}
        productName={VENDOR_SITE.name}
        companyName={VENDOR_SITE.brandName}
        onToggle={onToggle}
        collapsed={collapsed}
      />
      <div className="min-h-0 flex-1 overflow-y-auto overflow-x-hidden px-3 pb-4">
        <nav aria-label="Vendor" className="flex flex-col gap-0.5 pt-3">
          {NAV.map((item) => (
            <SidebarNavRow key={item.id} label={item.label} icon={item.icon} href={item.href} active={isActive(item.href)} collapsed={collapsed} />
          ))}
        </nav>

        <SidebarGroupLabel collapsed={collapsed}>Needs attention</SidebarGroupLabel>
        <nav aria-label="Needs attention" className="flex flex-col gap-0.5">
          {healthItems.map((item) => (
            <SidebarNavRow
              key={item.href}
              label={item.label}
              icon={item.icon}
              href={item.href}
              badge={item.count}
              active={healthActive(item.href)}
              collapsed={collapsed}
            />
          ))}
        </nav>

        <SidebarGroupLabel collapsed={collapsed}>Catalog</SidebarGroupLabel>
        <nav aria-label="Catalog" className="flex flex-col gap-0.5">
          {TOOLS.map((item) => (
            <SidebarNavRow key={item.href} label={item.label} icon={item.icon} href={item.href} active={isActive(item.href)} collapsed={collapsed} />
          ))}
        </nav>
      </div>
    </SidebarShell>
  )
}
