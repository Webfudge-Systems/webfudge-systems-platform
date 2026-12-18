'use client'

import Link from 'next/link'
import Image from 'next/image'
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
  PanelLeftClose,
  Home,
  CreditCard,
  UserCircle,
  Sparkles,
} from 'lucide-react'
import { SidebarProductBranding } from '@webfudge/ui'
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
    <div
      className={`${
        collapsed ? 'w-16' : 'w-64'
      } h-full min-h-0 bg-white border-r border-line flex flex-col overflow-hidden transition-[width] duration-300`}
    >
      <div className="shrink-0 px-4 pt-4 pb-3">
        <div
          className={`flex gap-2 ${
            collapsed ? 'flex-col items-center' : 'items-center justify-between'
          }`}
        >
          {collapsed ? (
            <Link href={IS_SAAS ? '/home' : '/'} className="flex shrink-0" aria-label={`${ACCOUNTS_SITE.name} home`}>
              <Image
                src={ACCOUNTS_SITE.logoPath}
                alt={ACCOUNTS_SITE.brandName}
                width={32}
                height={32}
                className="h-8 w-8 object-contain"
                priority
              />
            </Link>
          ) : (
            <Link
              href={IS_SAAS ? '/home' : '/'}
              className="flex min-w-0 flex-1 items-center gap-2.5"
              aria-label={`${ACCOUNTS_SITE.name} home`}
            >
              <Image
                src={ACCOUNTS_SITE.logoPath}
                alt={ACCOUNTS_SITE.brandName}
                width={44}
                height={44}
                className="h-11 w-11 shrink-0 object-contain"
                priority
              />
              <SidebarProductBranding
                productName={ACCOUNTS_SITE.name}
                companyName={ACCOUNTS_SITE.brandName}
              />
            </Link>
          )}
          <button
            type="button"
            onClick={onToggle}
            className="grid h-9 w-9 shrink-0 place-items-center rounded-full border border-line bg-white transition-colors hover:bg-canvas"
            aria-label="Hide sidebar"
          >
            <PanelLeftClose className="h-4 w-4 text-ink-2" strokeWidth={1.75} />
          </button>
        </div>
        {!collapsed ? (
          <div
            className="mt-3 h-px w-full bg-line"
            aria-hidden
          />
        ) : null}
        {IS_SAAS ? (
          <div className="mt-3">
            <SidebarOrgSwitcher collapsed={collapsed} />
          </div>
        ) : null}
      </div>

      <div className="flex-1 min-h-0 overflow-y-auto px-3 pb-4 pt-2 space-y-0.5">
        {items.map((item) => {
          const Icon = item.icon
          const active = item.href === '/' ? pathname === '/' : pathname.startsWith(item.href)
          return (
            <Link
              key={item.href}
              href={item.href}
              className={`group flex items-center rounded-full text-sm font-medium transition-colors ${
                collapsed ? 'h-11 w-11 justify-center' : 'gap-3 px-3 py-2.5'
              } ${active ? 'bg-canvas text-ink' : 'text-ink-2 hover:bg-canvas/70 hover:text-ink'}`}
              title={collapsed ? (item.comingSoon ? `${item.label} (coming soon)` : item.label) : undefined}
            >
              <Icon
                className={`h-[18px] w-[18px] shrink-0 ${active ? 'text-accent' : 'text-ink-2 group-hover:text-ink'}`}
                strokeWidth={1.75}
              />
              {!collapsed && (
                <span className="flex min-w-0 flex-1 items-center gap-2">
                  <span className="truncate">{item.label}</span>
                  {item.comingSoon ? (
                    <span className="shrink-0 rounded-pill bg-canvas px-2 py-0.5 text-[10px] font-medium text-ink-3">
                      Soon
                    </span>
                  ) : null}
                </span>
              )}
            </Link>
          )
        })}
      </div>
    </div>
  )
}
