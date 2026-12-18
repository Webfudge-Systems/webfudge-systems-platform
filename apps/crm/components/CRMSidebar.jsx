'use client'

import { useState, useEffect, useCallback } from 'react'
import Link from 'next/link'
import Image from 'next/image'
import { usePathname, useRouter } from 'next/navigation'
import { LoadingSpinner, SidebarProductBranding } from '@webfudge/ui'
import { isHiddenInSaas } from '../lib/saasHiddenRoutes'
import {
  LayoutDashboard,
  FolderKanban,
  Users,
  Briefcase,
  Building2,
  UserCheck,
  FileText,
  Receipt,
  CheckSquare,
  BarChart3,
  Settings as SettingsIcon,
  Calendar,
  GitBranch,
  MessageSquare,
  FolderOpen,
  FileStack,
  PanelLeftClose,
  Plus,
  DollarSign,
  Pencil,
  Trash2,
  Activity,
  CalendarDays,
  ChevronRight,
} from 'lucide-react'
import SubSidebar from './SubSidebar'
import { fetchGlobalActivityFeed } from '../lib/api/crmActivityService'
import { canReadCRM, canManageCRM } from '../lib/rbac'
import { CRM_SITE } from '../lib/site'

function formatRelativeTime(dateString) {
  if (!dateString) return ''
  const date = new Date(dateString)
  if (Number.isNaN(date.getTime())) return ''
  const now = Date.now()
  const diffMs = now - date.getTime()
  const diffMin = Math.floor(diffMs / 60000)
  const diffHour = Math.floor(diffMin / 60)
  const diffDay = Math.floor(diffHour / 24)
  if (diffMin < 1) return 'just now'
  if (diffMin < 60) return `${diffMin}m ago`
  if (diffHour < 24) return `${diffHour}h ago`
  if (diffDay < 7) return `${diffDay}d ago`
  return date.toLocaleDateString(undefined, { month: 'short', day: 'numeric' })
}

function activityDetailHref(row) {
  const st = String(row?.subjectType || '').toLowerCase()
  const id = row?.subjectId
  if (id == null || id === '') return null
  if (st === 'contact') return `/sales/contacts/${id}`
  if (st === 'lead_company') return `/sales/lead-companies/${id}`
  if (st === 'deal') return `/sales/deals/${id}`
  return null
}

function activityIconFor(row) {
  const action = String(row?.action || '').toLowerCase()
  if (action === 'comment') return MessageSquare
  if (action === 'create') return Plus
  if (action === 'update') return Pencil
  if (action === 'delete') return Trash2
  return Activity
}

const comingSoonHref = (feature) => `/coming-soon?feature=${encodeURIComponent(feature)}`

const SIDEBAR_ACTIVITY_LIMIT = 10

export default function CRMSidebar({ collapsed = false, onToggle }) {
  const [subSidebarOpen, setSubSidebarOpen] = useState(false)
  const [currentSection, setCurrentSection] = useState(null)
  const [feedItems, setFeedItems] = useState([])
  const [loadingFeed, setLoadingFeed] = useState(true)
  const pathname = usePathname()
  const router = useRouter()

  const isActive = (href) => {
    if (!href || href === '/') return pathname === '/'
    return pathname.startsWith(href)
  }

  const isSalesActive = () => pathname.startsWith('/sales/')
  /** Proposals / tasks live under /clients/* URLs but belong to Workspace in the nav. */
  const isWorkspaceClientRoute = () =>
    pathname.startsWith('/clients/proposals') || pathname.startsWith('/clients/tasks')
  const isWorkspaceActive = () =>
    pathname.startsWith('/workspace') ||
    pathname.startsWith('/calendar') ||
    pathname.startsWith('/meetings') ||
    pathname.startsWith('/threads') ||
    pathname.startsWith('/activities') ||
    isWorkspaceClientRoute()
  const isClientsActive = () => pathname.startsWith('/clients/') && !isWorkspaceClientRoute()
  const isAnalyticsActive = () => pathname.startsWith('/analytics')

  const handleTopLevelClick = (sectionId) => {
    setCurrentSection(sectionId)
    setSubSidebarOpen(true)
  }

  const closeSubSidebar = () => {
    setSubSidebarOpen(false)
    setCurrentSection(null)
  }

  const handleNavigate = () => {
    closeSubSidebar()
  }

  const loadFeed = useCallback(async () => {
    try {
      setLoadingFeed(true)
      const { data } = await fetchGlobalActivityFeed({ limit: SIDEBAR_ACTIVITY_LIMIT })
      setFeedItems(Array.isArray(data) ? data : [])
    } catch (e) {
      console.error('Sidebar activity feed:', e)
      setFeedItems([])
    } finally {
      setLoadingFeed(false)
    }
  }, [])

  useEffect(() => {
    loadFeed()
    const interval = setInterval(loadFeed, 30000)
    return () => clearInterval(interval)
  }, [loadFeed])

  const onActivityClick = (row) => {
    const href = activityDetailHref(row)
    if (href) router.push(href)
  }

  const mainNavigationItems = [
    {
      id: 'dashboard',
      module: 'dashboard',
      label: 'Dashboard',
      icon: LayoutDashboard,
      href: '/',
      hasSubNav: false,
    },
    {
      id: 'sales',
      label: 'Sales',
      icon: DollarSign,
      hasSubNav: true,
    },
    {
      id: 'workspace',
      label: 'Workspace',
      icon: FolderKanban,
      hasSubNav: true,
    },
    {
      id: 'clients',
      label: 'Clients',
      icon: Building2,
      hasSubNav: true,
    },
  ]

  const navigationData = [
    {
      id: 'sales',
      label: 'Sales',
      children: [
        {
          id: 'lead-companies',
          module: 'leads',
          label: 'Lead Companies',
          icon: Users,
          href: '/sales/lead-companies',
        },
        {
          id: 'contacts',
          module: 'contacts',
          label: 'Contacts',
          icon: UserCheck,
          href: '/sales/contacts',
        },
        {
          id: 'opportunities',
          module: 'deals',
          label: 'Deals',
          icon: Briefcase,
          href: '/sales/deals',
        },
        {
          id: 'pipeline',
          module: 'deals',
          label: 'Pipeline Board',
          icon: BarChart3,
          href: '/sales/deals/pipeline',
        },
        // G14: cadences (SaaS only)
        ...(process.env.NEXT_PUBLIC_PLATFORM_MODE === 'saas'
          ? [{ id: 'cadences', module: 'leads', label: 'Cadences', icon: GitBranch, href: '/sales/cadences' }]
          : []),
      ],
    },
    {
      id: 'workspace',
      label: 'Workspace',
      children: [
        {
          id: 'threads',
          module: 'leads',
          label: 'Threads',
          icon: MessageSquare,
          href: '/threads',
        },
        {
          id: 'activity-log',
          module: 'dashboard',
          label: 'Activity log',
          icon: Activity,
          href: '/activities',
        },
        {
          id: 'proposals',
          module: 'proposals',
          label: 'Proposals',
          icon: FileText,
          href: '/clients/proposals',
        },
        {
          id: 'tasks',
          module: 'client_projects',
          label: 'Tasks',
          icon: CheckSquare,
          href: '/clients/tasks',
        },
        {
          id: 'meetings',
          module: 'meetings',
          label: 'Meetings',
          icon: Calendar,
          href: '/meetings',
        },
        {
          id: 'calendar',
          module: 'calendar',
          label: 'Calendar',
          icon: CalendarDays,
          href: '/calendar',
        },
        {
          id: 'documents',
          label: 'Documents',
          icon: FileStack,
          href: comingSoonHref('Documents'),
        },
      ],
    },
    {
      id: 'clients',
      label: 'Clients',
      children: [
        {
          id: 'client-accounts',
          module: 'client_accounts',
          label: 'Client Accounts',
          icon: Building2,
          href: '/clients/accounts',
        },
        {
          id: 'invoices',
          module: 'client_invoices',
          label: 'Invoices',
          icon: Receipt,
          href: '/clients/invoices',
        },
        {
          id: 'projects',
          module: 'client_projects',
          label: 'Projects',
          icon: FolderOpen,
          href: '/clients/projects',
        },
      ],
    },
    {
      id: 'analytics',
      label: 'Analytics',
      children: [
        {
          id: 'analytics-home',
          module: 'analytics',
          label: 'Overview',
          icon: BarChart3,
          href: '/analytics',
        },
        {
          id: 'reports',
          module: 'analytics',
          label: 'Reports & Forecasts',
          icon: BarChart3,
          href: comingSoonHref('Analytics'),
        },
        // G24: ad attribution (SaaS only)
        ...(process.env.NEXT_PUBLIC_PLATFORM_MODE === 'saas'
          ? [{ id: 'ad-attribution', module: 'analytics', label: 'Ad attribution', icon: BarChart3, href: '/analytics/ad-attribution' }]
          : []),
      ],
    },
  ]

  const visibleNavigationData = navigationData
    .map((section) => ({
      ...section,
      children: (section.children || []).filter(
        (item) => (!item.module || canReadCRM(item.module)) && !isHiddenInSaas(item.href)
      ),
    }))
    .filter((section) => section.children.length > 0)
  const visibleMainNavigationItems = mainNavigationItems.filter((item) => {
    if (item.module) return canReadCRM(item.module)
    if (!item.hasSubNav) return true
    return visibleNavigationData.some((section) => section.id === item.id)
  })
  const canReadAnalytics = canReadCRM('analytics') && !isHiddenInSaas('/analytics')
  const showAutomations = process.env.NEXT_PUBLIC_PLATFORM_MODE === 'saas' // P6 engine is SaaS-only
  // Settings link follows the SaaS hide list too (/settings is hidden on SaaS until enabled there).
  const canOpenSettings = (canReadCRM('settings') || canManageCRM('settings')) && !isHiddenInSaas('/settings')
  const isSettingsActive = () => pathname.startsWith('/settings')

  const navRowClass = (active) =>
 `group flex w-full items-center rounded-full text-sm font-medium transition-colors ${
      collapsed ? 'h-11 w-11 justify-center' : 'gap-3 px-3 py-2.5'
    } ${active ? 'bg-canvas text-ink' : 'text-ink-2 hover:bg-canvas/70 hover:text-ink'}`
  const navIconClass = (active) =>
 `h-[18px] w-[18px] shrink-0 ${active ? 'text-accent' : 'text-ink-2 group-hover:text-ink'}`

  const renderNavRow = ({ key, label, Icon, active, onClick, href, chevron }) => {
    const content = (
      <>
        <Icon className={navIconClass(active)} strokeWidth={1.75} />
        {!collapsed && <span className="flex-1 truncate text-left">{label}</span>}
        {!collapsed && chevron ? <ChevronRight className="h-4 w-4 text-ink-3" /> : null}
      </>
    )
    if (href) {
      return (
        <Link key={key} href={href} className={navRowClass(active)} title={collapsed ? label : undefined}>
          {content}
        </Link>
      )
    }
    return (
      <button
        key={key}
        type="button"
        onClick={onClick}
        className={navRowClass(active)}
        title={collapsed ? label : undefined}
      >
        {content}
      </button>
    )
  }

  const groupLabel = (text) =>
    !collapsed && <p className="px-3 pb-1.5 pt-5 text-[11px] font-medium text-ink-3">{text}</p>

  return (
    <>
      <div
        className={`${
          collapsed ? 'w-20' : 'w-64'
        } flex h-full min-h-0 flex-shrink-0 flex-col overflow-hidden border-r border-line bg-white transition-[width] duration-300`}
      >
        <div className="shrink-0 px-4 pb-2 pt-5">
          <div
            className={`flex gap-2 ${
              collapsed ? 'flex-col items-center' : 'items-center justify-between'
            }`}
          >
            {collapsed ? (
              <Link href="/" className="flex shrink-0" aria-label={`${CRM_SITE.name} home`}>
                <Image
                  src={CRM_SITE.logoPath}
                  alt={CRM_SITE.brandName}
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
                aria-label={`${CRM_SITE.name} home`}
              >
                <Image
                  src={CRM_SITE.logoPath}
                  alt={CRM_SITE.brandName}
                  width={40}
                  height={40}
                  className="h-10 w-10 shrink-0 object-contain"
                  priority
                />
                <SidebarProductBranding
                  productName={CRM_SITE.name}
                  companyName={CRM_SITE.brandName}
                />
              </Link>
            )}
            <button
              type="button"
              onClick={onToggle}
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-line bg-white text-ink-2 transition-colors hover:text-ink"
              aria-label="Hide sidebar"
            >
              <PanelLeftClose className="h-[18px] w-[18px]" strokeWidth={1.75} />
            </button>
          </div>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto overflow-x-hidden px-3 pb-4">
          <nav className={`flex flex-col gap-0.5 pt-3 ${collapsed ? 'items-center' : ''}`}>
            {visibleMainNavigationItems.map((item) => {
              const sectionActive =
                (item.id === 'sales' && isSalesActive()) ||
                (item.id === 'workspace' && isWorkspaceActive()) ||
                (item.id === 'clients' && isClientsActive())
              const linkActive = item.href ? isActive(item.href) : false
              const active = item.hasSubNav ? sectionActive : linkActive
              return renderNavRow({
                key: item.id,
                label: item.label,
                Icon: item.icon,
                active,
                chevron: item.hasSubNav,
                href: item.hasSubNav ? undefined : item.href,
                onClick: () => handleTopLevelClick(item.id),
              })
            })}
            {renderNavRow({
              key: 'automation',
              label: 'Automation',
              Icon: GitBranch,
              active: pathname.startsWith('/automations'),
              href: '/automations',
            })}
          </nav>

          {(canReadAnalytics || canOpenSettings) && (
            <>
              {groupLabel('System')}
              <nav className={`flex flex-col gap-0.5 ${collapsed ? 'items-center pt-3' : ''}`}>
                {canReadAnalytics
                  ? renderNavRow({
                      key: 'analytics',
                      label: 'Analytics',
                      Icon: BarChart3,
                      active: isAnalyticsActive(),
                      chevron: true,
                      onClick: () => handleTopLevelClick('analytics'),
                    })
                  : null}
                {canOpenSettings
                  ? renderNavRow({
                      key: 'settings',
                      label: 'Settings',
                      Icon: SettingsIcon,
                      active: isSettingsActive(),
                      href: '/settings',
                    })
                  : null}
              </nav>
            </>
          )}

          {!collapsed && canReadCRM('dashboard') && (
            <div className="pt-5">
              <div className="rounded-card bg-canvas p-4">
                <div className="flex items-center justify-between">
                  <span className="text-sm font-semibold text-ink">Latest activity</span>
                  <span className="flex shrink-0 items-center gap-3">
                    <Link href="/activities" className="text-xs font-medium text-accent hover:underline">
                      Full log
                    </Link>
                    <button
                      type="button"
                      onClick={() => loadFeed()}
                      className="text-xs text-ink-3 hover:text-ink"
                    >
                      Refresh
                    </button>
                  </span>
                </div>
                <div className="mt-2 max-h-72 divide-y divide-line overflow-y-auto overscroll-contain">
                  {loadingFeed ? (
                    <div className="flex justify-center py-6">
                      <LoadingSpinner size="sm" />
                    </div>
                  ) : feedItems.length === 0 ? (
                    <p className="py-6 text-center text-xs text-ink-3">No activity yet</p>
                  ) : (
                    feedItems.slice(0, SIDEBAR_ACTIVITY_LIMIT).map((row) => {
                      const AIcon = activityIconFor(row)
                      const href = activityDetailHref(row)
                      const summary = String(row.summary || 'Activity').trim() || 'Activity'
                      const ts = formatRelativeTime(row.createdAt)
                      return (
                        <button
                          key={row.id}
                          type="button"
                          disabled={!href}
                          onClick={() => onActivityClick(row)}
                          className={`flex w-full items-start gap-2.5 py-2.5 text-left transition-colors ${
                            href ? 'cursor-pointer hover:opacity-80' : 'cursor-default'
                          }`}
                        >
                          <div className="mt-0.5 flex h-7 w-7 flex-shrink-0 items-center justify-center rounded-full bg-white">
                            <AIcon className="h-3.5 w-3.5 text-ink-2" />
                          </div>
                          <div className="min-w-0 flex-1">
                            <div className="line-clamp-2 text-xs font-medium leading-snug text-ink">
                              {summary}
                            </div>
                            {ts && <div className="mt-0.5 text-[11px] text-ink-3">{ts}</div>}
                          </div>
                        </button>
                      )
                    })
                  )}
                </div>
              </div>
            </div>
          )}
        </div>
      </div>

      <SubSidebar
        isOpen={subSidebarOpen}
        onClose={closeSubSidebar}
        currentSection={currentSection}
        navigationData={visibleNavigationData}
        onNavigate={handleNavigate}
      />
    </>
  )
}
