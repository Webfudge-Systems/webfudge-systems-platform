'use client'

import { useState, useEffect, useCallback } from 'react'
import Link from 'next/link'
import { usePathname, useRouter } from 'next/navigation'
import {
  IS_SAAS_PLATFORM,
  ListSkeleton,
  SidebarBrandHeader,
  SidebarGroupLabel,
  SidebarNavRow,
  SidebarSectionPanel,
  SidebarShell,
  useSaasFeatureOffered,
  visibleNavItems,
} from '@webfudge/ui'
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
  Plus,
  DollarSign,
  Pencil,
  Trash2,
  Activity,
  CalendarDays,
  Search,
  Package,
} from 'lucide-react'
import { fetchGlobalActivityFeed } from '../lib/api/crmActivityService'
import { canReadCRM, canManageCRM, PRODUCT_MODULES } from '../lib/rbac'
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

/** `module` may be a list: any one of them opens the page. */
const canSeeItem = (item) =>
  !isHiddenInSaas(item.href) &&
  (!item.module || [].concat(item.module).some((m) => canReadCRM(m) || (m === 'settings' && canManageCRM(m))))

const SIDEBAR_ACTIVITY_LIMIT = 10

export default function CRMSidebar({ collapsed = false, onToggle }) {
  const [openGroupId, setOpenGroupId] = useState(null)
  const [feedItems, setFeedItems] = useState([])
  const [loadingFeed, setLoadingFeed] = useState(true)
  const pathname = usePathname()
  const router = useRouter()

  const loadFeed = useCallback(async () => {
    try {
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

  const findLeadsOffered = useSaasFeatureOffered('crm.prospecting')

  // Groups are named after what is in them; a page people open on its own gets its own row.
  const mainItems = visibleNavItems(
    [
      { id: 'dashboard', module: 'dashboard', label: 'Dashboard', icon: LayoutDashboard, href: '/' },
      {
        id: 'sales',
        label: 'Sales',
        icon: DollarSign,
        children: [
          { id: 'lead-companies', module: 'leads', label: 'Lead Companies', icon: Users, href: '/sales/lead-companies' },
          // Only while the backend has it switched on (SaaS); the page asks Free plans to upgrade
          ...(IS_SAAS_PLATFORM && findLeadsOffered
            ? [{ id: 'find-leads', module: 'leads', label: 'Find leads', icon: Search, href: '/sales/find-leads' }]
            : []),
          { id: 'contacts', module: 'contacts', label: 'Contacts', icon: UserCheck, href: '/sales/contacts' },
          { id: 'opportunities', module: 'deals', label: 'Deals', icon: Briefcase, href: '/sales/deals' },
          { id: 'pipeline', module: 'deals', label: 'Pipeline Board', icon: BarChart3, href: '/sales/deals/pipeline' },
          // G14: cadences (SaaS only)
          ...(IS_SAAS_PLATFORM ? [{ id: 'cadences', module: 'leads', label: 'Cadences', icon: GitBranch, href: '/sales/cadences' }] : []),
        ],
      },
      { id: 'clients', module: 'client_accounts', label: 'Clients', icon: Building2, href: '/clients/accounts' },
      {
        id: 'billing',
        label: 'Quotes & invoices',
        icon: Receipt,
        children: [
          { id: 'proposals', module: 'proposals', label: 'Proposals & quotes', icon: FileText, href: '/clients/proposals' },
          { id: 'invoices', module: 'client_invoices', label: 'Invoices', icon: Receipt, href: '/clients/invoices' },
          { id: 'products', module: PRODUCT_MODULES, label: 'Products & prices', icon: Package, href: '/products' },
        ],
      },
      {
        id: 'delivery',
        label: 'Tasks & projects',
        icon: FolderKanban,
        children: [
          { id: 'tasks', module: 'client_projects', label: 'Tasks', icon: CheckSquare, href: '/clients/tasks' },
          { id: 'projects', module: 'client_projects', label: 'Projects', icon: FolderOpen, href: '/clients/projects' },
          { id: 'documents', label: 'Documents', icon: FileStack, href: comingSoonHref('Documents') },
        ],
      },
      {
        id: 'schedule',
        label: 'Schedule',
        icon: CalendarDays,
        children: [
          { id: 'meetings', module: 'meetings', label: 'Meetings', icon: Calendar, href: '/meetings' },
          { id: 'calendar', module: 'calendar', label: 'Calendar', icon: CalendarDays, href: '/calendar' },
        ],
      },
      { id: 'threads', module: 'leads', label: 'Threads', icon: MessageSquare, href: '/threads' },
      // The workflow engine is SaaS-only
      ...(IS_SAAS_PLATFORM ? [{ id: 'automation', label: 'Automation', icon: GitBranch, href: '/automations' }] : []),
    ],
    canSeeItem
  )
  const systemItems = visibleNavItems(
    [
      {
        id: 'analytics',
        label: 'Analytics',
        icon: BarChart3,
        children: [
          { id: 'analytics-home', module: 'analytics', label: 'Overview', icon: BarChart3, href: '/analytics' },
          { id: 'reports', module: 'analytics', label: 'Reports & Forecasts', icon: BarChart3, href: comingSoonHref('Analytics') },
          // G24: ad attribution (SaaS only)
          ...(IS_SAAS_PLATFORM
            ? [{ id: 'ad-attribution', module: 'analytics', label: 'Ad attribution', icon: BarChart3, href: '/analytics/ad-attribution' }]
            : []),
          { id: 'activity-log', module: 'dashboard', label: 'Activity log', icon: Activity, href: '/activities' },
        ],
      },
      { id: 'settings', module: 'settings', label: 'Settings', icon: SettingsIcon, href: '/settings' },
    ],
    canSeeItem
  )

  const allItems = [...mainItems, ...systemItems]
  // The closest page wins, so /sales/deals/pipeline marks Pipeline Board and not Deals as well.
  const activeHref = allItems
    .flatMap((item) => (item.children || [item]).map((page) => page.href))
    .filter((href) => pathname === href || (href !== '/' && pathname.startsWith(`${href}/`)))
    .sort((a, b) => b.length - a.length)[0]
  const isItemActive = (item) => (item.children ? item.children.some(isItemActive) : item.href === activeHref)
  const openGroup = allItems.find((item) => item.children && item.id === openGroupId)

  const renderRow = (item) => (
    <SidebarNavRow
      key={item.id}
      label={item.label}
      icon={item.icon}
      href={item.href}
      onClick={item.children ? () => setOpenGroupId(item.id) : undefined}
      chevron={Boolean(item.children)}
      active={isItemActive(item)}
      collapsed={collapsed}
    />
  )

  return (
    <>
      <SidebarShell collapsed={collapsed}>
        <SidebarBrandHeader logoPath={CRM_SITE.logoPath} productName={CRM_SITE.name} companyName={CRM_SITE.brandName} onToggle={onToggle} collapsed={collapsed} />

        <div className="min-h-0 flex-1 overflow-y-auto overflow-x-hidden px-3 pb-4">
          <nav className={`flex flex-col gap-0.5 pt-3 ${collapsed ? 'items-center' : ''}`}>
            {mainItems.map(renderRow)}
          </nav>

          {systemItems.length > 0 && (
            <>
              <SidebarGroupLabel collapsed={collapsed}>System</SidebarGroupLabel>
              <nav className={`flex flex-col gap-0.5 ${collapsed ? 'items-center pt-3' : ''}`}>{systemItems.map(renderRow)}</nav>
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
                      onClick={() => {
                        setLoadingFeed(true)
                        loadFeed()
                      }}
                      className="text-xs text-ink-3 hover:text-ink"
                    >
                      Refresh
                    </button>
                  </span>
                </div>
                <div className="mt-2 max-h-72 divide-y divide-line overflow-y-auto overscroll-contain">
                  {loadingFeed ? (
                    <ListSkeleton rows={3} className="px-2" />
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
      </SidebarShell>

      <SidebarSectionPanel
        isOpen={Boolean(openGroup)}
        onClose={() => setOpenGroupId(null)}
        title={openGroup?.label}
        items={openGroup?.children}
        isActive={isItemActive}
        onNavigate={() => setOpenGroupId(null)}
      />
    </>
  )
}
