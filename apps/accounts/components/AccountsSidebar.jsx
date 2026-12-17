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
} from 'lucide-react'
import { SidebarProductBranding } from '@webfudge/ui'
import { getAppUrl } from '@webfudge/utils'
import { ACCOUNTS_SITE } from '../lib/site'

const items = [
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
            <Link href="/" className="flex shrink-0" aria-label={`${ACCOUNTS_SITE.name} home`}>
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
              href="/"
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
            className="shrink-0 rounded-lg p-2 transition-colors hover:bg-canvas"
            aria-label="Hide sidebar"
          >
            <PanelLeftClose className="w-5 h-5 text-brand-foreground" strokeWidth={1.75} />
          </button>
        </div>
        {!collapsed ? (
          <div
            className="mt-3 h-px w-full bg-line"
            aria-hidden
          />
        ) : null}
      </div>

      <div className="flex-1 min-h-0 overflow-y-auto p-3 space-y-2">
        {items.map((item) => {
          const Icon = item.icon
          const active = item.href === '/' ? pathname === '/' : pathname.startsWith(item.href)
          return (
            <Link
              key={item.href}
              href={item.href}
              className={`flex items-center gap-3 rounded-xl px-3 py-2.5 border transition-colors ${
                active
                  ? 'bg-accent text-white border-brand-primary/30'
                  : item.comingSoon
                    ? 'bg-white text-ink-2 border-line hover:bg-canvas'
                    : 'bg-white text-ink-2 border-line hover:bg-canvas'
              }`}
              title={collapsed ? (item.comingSoon ? `${item.label} (coming soon)` : item.label) : undefined}
            >
              <Icon className="w-4 h-4 shrink-0" />
              {!collapsed && (
                <span className="flex min-w-0 flex-1 items-center gap-2">
                  <span className="truncate text-sm font-medium">{item.label}</span>
                  {item.comingSoon ? (
                    <span
                      className={`shrink-0 rounded-md px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide ${
                        active ? 'bg-white/20 text-white' : 'bg-canvas text-ink-2'
                      }`}
                    >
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
