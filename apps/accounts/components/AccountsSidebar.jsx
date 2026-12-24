'use client'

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
import { SidebarBrandHeader, SidebarNavRow, SidebarShell } from '@webfudge/ui'
import { getAppUrl } from '@webfudge/utils'
import { ACCOUNTS_SITE } from '../lib/site'
import { IS_SAAS } from '../lib/saas'
import { SidebarOrgSwitcher } from './saas/HubShell'

const adminItems = [
  { label: 'Dashboard', href: '/', icon: LayoutDashboard },
  { label: 'Users', href: '/users', icon: Users },
  { label: 'Roles & Permissions', href: '/roles', icon: Shield },
  { label: 'Departments', href: '/departments', icon: Building2 },
  { label: 'Teams', href: '/teams', icon: UsersRound, comingSoon: true },
  { label: 'Security', href: '/security', icon: Lock },
  { label: 'Audit Logs', href: '/audit-logs', icon: ClipboardList },
  { label: 'Organization', href: '/settings', icon: Settings },
  { label: 'App Access', href: '/app-access', icon: Grid3X3 },
  { label: 'Invoice', href: getAppUrl('invoice'), icon: FileText },
]

// SaaS: Home and billing sit above the admin tools; Profile (edit details, password) at the end.
const items = IS_SAAS
  ? [
      { label: 'Home', href: '/home', icon: Home },
      { label: 'Apps & billing', href: '/billing', icon: CreditCard },
      { label: 'AI approvals', href: '/ai-approvals', icon: Sparkles },
      ...adminItems,
      { label: 'Profile', href: '/profile', icon: UserCircle },
    ]
  : adminItems

export default function AccountsSidebar({ collapsed = false, onToggle }) {
  const pathname = usePathname()
  return (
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
      <nav aria-label="Accounts" className="flex min-h-0 flex-1 flex-col gap-0.5 overflow-y-auto px-3 pb-4 pt-3">
        {items.map((item) => (
          <SidebarNavRow
            key={item.href}
            label={item.label}
            icon={item.icon}
            href={item.href}
            active={item.href === '/' ? pathname === '/' : pathname.startsWith(item.href)}
            tag={item.comingSoon ? 'Soon' : null}
            collapsed={collapsed}
            title={collapsed && item.comingSoon ? `${item.label} (coming soon)` : undefined}
          />
        ))}
      </nav>
    </SidebarShell>
  )
}
