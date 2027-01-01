'use client'

import { useState } from 'react'
import { usePathname } from 'next/navigation'
import { Building2, ClipboardList, CreditCard, FileText, Grid3X3, Home, LayoutDashboard, Lock, Settings, Shield, Sparkles, UserCircle, Users } from 'lucide-react'
import { SidebarBrandHeader, SidebarGroupLabel, SidebarNavRow, SidebarSectionPanel, SidebarShell } from '@webfudge/ui'
import { getAppUrl } from '@webfudge/utils'
import { ACCOUNTS_SITE } from '../lib/site'
import { IS_SAAS } from '../lib/saas'
import { SidebarOrgSwitcher } from './saas/HubShell'

const isExternal = (href) => /^https?:\/\//.test(href)

// The daily pages sit on top, setup pages under "System": the same order as Grow and Work.
const MAIN = [
  ...(IS_SAAS ? [{ id: 'home', label: 'Home', href: '/home', icon: Home }] : []),
  { id: 'dashboard', label: 'Dashboard', href: '/', icon: LayoutDashboard },
  { id: 'users', label: 'Users', href: '/users', icon: Users },
  { id: 'roles', label: 'Roles & permissions', href: '/roles', icon: Shield },
  { id: 'departments', label: 'Departments', href: '/departments', icon: Building2 },
]
const SYSTEM = [
  ...(IS_SAAS ? [{ id: 'billing', label: 'Apps & billing', href: '/billing', icon: CreditCard }] : []),
  {
    id: 'organization',
    label: 'Organization',
    icon: Settings,
    children: [
      { label: 'Organization details', href: '/settings', icon: Settings },
      { label: 'App access', href: '/app-access', icon: Grid3X3 },
      // SaaS opens Fudge Invoice from Home, next to the other apps.
      ...(IS_SAAS ? [] : [{ label: 'Invoice app', href: getAppUrl('invoice'), icon: FileText }]),
    ],
  },
  {
    id: 'security',
    label: 'Security',
    icon: Lock,
    children: [
      { label: 'Security settings', href: '/security', icon: Lock },
      { label: 'Activity log', href: '/audit-logs', icon: ClipboardList },
      ...(IS_SAAS ? [{ label: 'AI approvals', href: '/ai-approvals', icon: Sparkles }] : []),
    ],
  },
  ...(IS_SAAS ? [{ id: 'profile', label: 'Profile', href: '/profile', icon: UserCircle }] : []),
]

export default function AccountsSidebar({ collapsed = false, onToggle }) {
  const pathname = usePathname()
  const [openId, setOpenId] = useState(null)

  const isActive = (href) => !isExternal(href) && (href === '/' ? pathname === '/' : pathname.startsWith(href))
  const openSection = SYSTEM.find((r) => r.id === openId && r.children)
  const renderRow = (row) => (
    <SidebarNavRow
      key={row.id}
      label={row.label}
      icon={row.icon}
      href={row.href}
      active={row.children ? row.children.some((c) => isActive(c.href)) : isActive(row.href)}
      chevron={Boolean(row.children)}
      collapsed={collapsed}
      onClick={row.children ? () => setOpenId(row.id) : undefined}
    />
  )
  const list = `flex flex-col gap-0.5 ${collapsed ? 'items-center' : ''}`

  return (
    <>
      <SidebarShell collapsed={collapsed}>
        <SidebarBrandHeader
          logoPath={ACCOUNTS_SITE.logoPath}
          productName={ACCOUNTS_SITE.name}
          companyName={ACCOUNTS_SITE.brandName}
          homeHref={IS_SAAS ? '/home' : '/'}
          onToggle={onToggle}
          collapsed={collapsed}
        />
        {IS_SAAS ? (
          <div className="px-3 pt-2">
            <SidebarOrgSwitcher collapsed={collapsed} />
          </div>
        ) : null}
        <div className="min-h-0 flex-1 overflow-y-auto px-3 pb-4 pt-3">
          <nav aria-label="Accounts" className={list}>{MAIN.map(renderRow)}</nav>
          <SidebarGroupLabel collapsed={collapsed}>System</SidebarGroupLabel>
          <nav aria-label="System" className={`${list} ${collapsed ? 'pt-3' : ''}`}>{SYSTEM.map(renderRow)}</nav>
        </div>
      </SidebarShell>

      <SidebarSectionPanel
        isOpen={Boolean(openSection)}
        onClose={() => setOpenId(null)}
        title={openSection?.label}
        items={openSection?.children || []}
        isActive={(item) => isActive(item.href)}
        onNavigate={() => setOpenId(null)}
      />
    </>
  )
}
