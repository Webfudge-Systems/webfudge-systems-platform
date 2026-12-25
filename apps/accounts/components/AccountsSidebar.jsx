'use client'

import { useState } from 'react'
import { usePathname } from 'next/navigation'
import {
  LayoutDashboard,
  Users,
  Shield,
  Building2,
  UsersRound,
  Lock,
  ClipboardList,
  Settings,
  Grid3X3,
  FileText,
  Home,
  CreditCard,
  UserCircle,
  Sparkles,
} from 'lucide-react'
import { SidebarBrandHeader, SidebarNavRow, SidebarSectionPanel, SidebarShell } from '@webfudge/ui'
import { getAppUrl } from '@webfudge/utils'
import { ACCOUNTS_SITE } from '../lib/site'
import { IS_SAAS } from '../lib/saas'
import { SidebarOrgSwitcher } from './saas/HubShell'

const isExternal = (href) => /^https?:\/\//.test(href)

// A few top-level rows; groups open the shared right-hand panel (same pattern as CRM and Connect).
const topRows = [
  ...(IS_SAAS
    ? [
        { id: 'home', label: 'Home', href: '/home', icon: Home },
        { id: 'billing', label: 'Apps & billing', href: '/billing', icon: CreditCard },
      ]
    : []),
  { id: 'dashboard', label: 'Dashboard', href: '/', icon: LayoutDashboard },
  { id: 'users', label: 'Users', href: '/users', icon: Users },
  {
    id: 'structure',
    label: 'Structure',
    icon: Shield,
    children: [
      { label: 'Roles & Permissions', href: '/roles', icon: Shield },
      { label: 'Departments', href: '/departments', icon: Building2 },
      { label: 'Teams (soon)', href: '/teams', icon: UsersRound },
    ],
  },
  {
    id: 'security',
    label: 'Security & compliance',
    icon: Lock,
    children: [
      { label: 'Security', href: '/security', icon: Lock },
      { label: 'Audit Logs', href: '/audit-logs', icon: ClipboardList },
      ...(IS_SAAS ? [{ label: 'AI approvals', href: '/ai-approvals', icon: Sparkles }] : []),
    ],
  },
  {
    id: 'organization',
    label: 'Organization',
    icon: Settings,
    children: [
      { label: 'Organization details', href: '/settings', icon: Settings },
      { label: 'App Access', href: '/app-access', icon: Grid3X3 },
      { label: 'Invoice app', href: getAppUrl('invoice'), icon: FileText },
    ],
  },
  ...(IS_SAAS ? [{ id: 'profile', label: 'Profile', href: '/profile', icon: UserCircle }] : []),
]

export default function AccountsSidebar({ collapsed = false, onToggle }) {
  const pathname = usePathname()
  const [openId, setOpenId] = useState(null)

  const isActive = (href) => !isExternal(href) && (href === '/' ? pathname === '/' : pathname.startsWith(href))
  const groupActive = (row) => (row.children || []).some((c) => isActive(c.href))
  const openSection = topRows.find((r) => r.id === openId && r.children)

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
          <div className="px-4 pb-1 pt-2">
            <SidebarOrgSwitcher collapsed={collapsed} />
          </div>
        ) : null}
        <nav aria-label="Accounts" className={`flex min-h-0 flex-1 flex-col gap-0.5 overflow-y-auto px-3 pb-4 pt-3 ${collapsed ? 'items-center' : ''}`}>
          {topRows.map((row) =>
            row.children ? (
              <SidebarNavRow
                key={row.id}
                label={row.label}
                icon={row.icon}
                active={groupActive(row)}
                chevron
                collapsed={collapsed}
                onClick={() => setOpenId(row.id)}
              />
            ) : (
              <SidebarNavRow
                key={row.id}
                label={row.label}
                icon={row.icon}
                href={row.href}
                active={isActive(row.href)}
                collapsed={collapsed}
              />
            )
          )}
        </nav>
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
