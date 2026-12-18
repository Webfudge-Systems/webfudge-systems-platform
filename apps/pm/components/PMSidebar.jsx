'use client'

import { useState, useEffect, useMemo } from 'react'
import Link from 'next/link'
import Image from 'next/image'
import { usePathname, useRouter, useSearchParams } from 'next/navigation'
import { IS_SAAS_PLATFORM, LoadingSpinner, SidebarProductBranding } from '@webfudge/ui'
import {
  LayoutDashboard,
  CheckSquare,
  Inbox,
  MessageCircle,
  Plus,
  ChevronRight,
  PanelLeftClose,
  FileText,
  Calendar,
  Gauge,
  Building2,
  PieChart,
  Clock,
  Repeat,
  Sparkles,
  Megaphone,
} from 'lucide-react'
import projectService from '../lib/api/projectService'
import { transformProject } from '../lib/api/dataTransformers'
import { canReadPM, canWritePM, canReadClientAccounts } from '../lib/rbac'
import { canCreateProjectsInPm } from '../lib/pmOrgRoles'
import { usePmSidebarBadges } from '../lib/usePmSidebarBadges'
import { PM_SITE } from '../lib/site'
import { isHiddenInSaas } from '../lib/saasHiddenRoutes'
import useWorkspaces from '../lib/useWorkspaces'
import WorkspaceSwitcher from './WorkspaceSwitcher'

export default function PMSidebar({ collapsed = false, onToggle }) {
  const pathname = usePathname()
  const searchParams = useSearchParams()
  const router = useRouter()

  const { inboxCount, messageCount } = usePmSidebarBadges()
  const [projects, setProjects] = useState([])
  const [loadingProjects, setLoadingProjects] = useState(true)
  const [showAllProjects, setShowAllProjects] = useState(false)
  const ws = useWorkspaces()
  const activeWorkspaceId = ws.activeId

  const isActive = (href) => {
    if (!href || href === '/') return pathname === '/'
    return pathname.startsWith(href)
  }

  useEffect(() => {
    if (!ws.ready) return undefined
    let cancelled = false
    const fetchProjects = async () => {
      try {
        setLoadingProjects(true)
        const response = await projectService.getAllProjects({
          pageSize: 20,
          sort: 'updatedAt:desc',
          workspaceId: activeWorkspaceId,
        })
        if (cancelled) return
        const items = response?.data || response || []
        setProjects(items.map(transformProject))
      } catch {
        if (!cancelled) setProjects([])
      } finally {
        if (!cancelled) setLoadingProjects(false)
      }
    }
    fetchProjects()
    return () => {
      cancelled = true
    }
  }, [activeWorkspaceId, ws.ready])

  const mainNavigationItems = [
    {
      id: 'dashboard',
      module: 'dashboard',
      label: 'Dashboard',
      icon: LayoutDashboard,
      href: '/',
    },
    {
      id: 'my-tasks',
      module: 'my_tasks',
      label: 'My Tasks',
      icon: CheckSquare,
      href: '/my-tasks',
    },
    {
      id: 'capacity',
      module: 'tasks',
      label: 'Capacity',
      icon: Gauge,
      href: '/capacity',
    },
    {
      id: 'triage',
      module: 'tasks',
      label: 'Smart triage',
      icon: Sparkles,
      href: '/triage',
      saasOnly: true, // W20: Fudge AI, SaaS only
    },
    {
      id: 'inbox',
      module: 'inbox',
      label: 'Inbox',
      icon: Inbox,
      href: '/inbox',
      badge: inboxCount,
    },
    {
      id: 'message',
      module: 'inbox',
      label: 'Message',
      icon: MessageCircle,
      href: '/message',
      badge: messageCount,
    },
    {
      id: 'timesheets',
      module: 'tasks',
      label: 'Timesheets',
      icon: Clock,
      href: '/timesheets',
    },
    {
      id: 'retainers',
      module: 'projects',
      label: 'Retainers',
      icon: Repeat,
      href: '/retainers',
    },
    // W17 Status Reporter (SaaS only): AI weekly project updates
    ...(IS_SAAS_PLATFORM
      ? [{ id: 'weekly-updates', module: 'projects', label: 'Weekly updates', icon: Megaphone, href: '/weekly-updates' }]
      : []),
    {
      id: 'goals',
      module: 'projects',
      label: 'Goals',
      icon: Target,
      href: '/goals',
    },
    {
      id: 'clients',
      module: 'client_accounts',
      label: 'Clients',
      icon: Building2,
      href: '/clients/accounts',
    },
    {
      id: 'reports',
      module: 'analytics',
      label: 'Portfolio',
      icon: PieChart,
      href: '/analytics',
    },
  ]

  const pmTools = [
    {
      label: 'Documents',
      module: 'projects',
      icon: FileText,
      href: '/docs',
    },
    { label: 'Calendar', module: 'calendar', icon: Calendar, href: '/calendar' },
  ]

  const visibleNavigationItems = mainNavigationItems.filter((item) => {
    if (isHiddenInSaas(item.href)) return false
    if (item.saasOnly && !IS_SAAS_PLATFORM) return false
    if (item.id === 'clients') return canReadClientAccounts()
    return canReadPM(item.module)
  })
  const visiblePmTools = pmTools.filter(
    (item) => (!item.module || canReadPM(item.module)) && !isHiddenInSaas(item.href)
  )
  const canReadProjects = canReadPM('projects')
  const canCreateProjects = canWritePM('projects') && canCreateProjectsInPm()

  const isPmToolActive = (item) => {
    if (item.comingSoonFeature) {
      return pathname === '/coming-soon' && searchParams.get('feature') === item.comingSoonFeature
    }
    if (item.href?.startsWith('/coming-soon')) {
      const feature = item.href.split('feature=')[1]?.split('&')[0]
      return pathname === '/coming-soon' && searchParams.get('feature') === feature
    }
    const pathOnly = item.href.split('?')[0]
    if (!pathOnly) return false
    return pathname === pathOnly || pathname.startsWith(`${pathOnly}/`)
  }

  const displayedProjects = useMemo(() => {
    if (loadingProjects) return []
    const collapsedCount = 4
    const expandedCount = 6
    if (showAllProjects) return projects.slice(0, expandedCount)
    return projects.slice(0, collapsedCount)
  }, [projects, showAllProjects, loadingProjects])

  const getProjectHealthStyles = (project) => {
    const s = project?.strapiStatus
    if (s === 'COMPLETED') return { icon: 'text-sage-ink', label: 'Completed' }
    if (s === 'CANCELLED') return { icon: 'text-ink-2', label: 'Cancelled' }
    if (s === 'ON_HOLD') return { icon: 'text-sky-ink', label: 'On hold' }
    const total = project?.totalTasks ?? 0
    const p = project?.progress ?? 0
    if (total === 0) return { icon: 'text-ink-2', label: 'No tasks yet' }
    if (p >= 72) return { icon: 'text-sage-ink', label: 'On track' }
    if (p >= 38) return { icon: 'text-sand-ink', label: 'In progress' }
    return { icon: 'text-rose-ink', label: 'Needs attention' }
  }

  const navRowClass = (active) =>
    `group flex w-full items-center rounded-full text-sm font-medium transition-colors ${
      collapsed ? 'h-11 w-11 justify-center' : 'gap-3 px-3 py-2.5'
    } ${active ? 'bg-canvas text-ink' : 'text-ink-2 hover:bg-canvas/70 hover:text-ink'}`
  const navIconClass = (active) =>
    `h-[18px] w-[18px] shrink-0 ${active ? 'text-accent' : 'text-ink-2 group-hover:text-ink'}`

  const groupLabel = (text, action) =>
    !collapsed && (
      <div className="flex items-center justify-between px-3 pb-1.5 pt-5">
        <p className="text-[11px] font-medium text-ink-3">{text}</p>
        {action}
      </div>
    )

  return (
    <div
      className={`${
        collapsed ? 'w-16' : 'w-64'
      } h-full min-h-0 bg-white border-r border-line flex flex-col overflow-hidden transition-[width] duration-300 flex-shrink-0`}
    >
      <div className="shrink-0 px-4 pt-4 pb-3">
        <div
          className={`flex gap-2 ${
            collapsed ? 'flex-col items-center' : 'items-center justify-between'
          }`}
        >
          {collapsed ? (
            <Link href="/" className="flex shrink-0" aria-label={`${PM_SITE.name} home`}>
              <Image
                src={PM_SITE.logoPath}
                alt={PM_SITE.brandName}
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
              aria-label={`${PM_SITE.name} home`}
            >
              <Image
                src={PM_SITE.logoPath}
                alt={PM_SITE.brandName}
                width={44}
                height={44}
                className="h-11 w-11 shrink-0 object-contain"
                priority
              />
              <SidebarProductBranding
                productName={PM_SITE.name}
                companyName={PM_SITE.brandName}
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
      </div>

      <div className="flex-1 min-h-0 overflow-y-auto overflow-x-hidden px-3 pb-4">
        {groupLabel('Navigate')}
        <nav className="space-y-0.5">
          {visibleNavigationItems.map((item) => {
            const Icon = item.icon
            const active = item.href
              ? item.id === 'clients'
                ? pathname.startsWith('/clients')
                : item.href.startsWith('/coming-soon')
                  ? pathname === '/coming-soon' &&
                    searchParams.get('feature') === item.href.split('feature=')[1]?.split('&')[0]
                  : isActive(item.href.split('?')[0])
              : false
            const badge = item.badge > 0 ? item.badge : 0
            const badgeLabel = badge > 9 ? '9+' : String(badge)
            return (
              <Link
                key={item.id}
                href={item.href || '/'}
                className={navRowClass(active)}
                title={collapsed ? item.label : undefined}
              >
                <span className="relative inline-flex">
                  <Icon className={navIconClass(active)} strokeWidth={1.75} />
                  {collapsed && badge > 0 ? (
                    <span className="absolute -right-1 -top-1 h-2 w-2 rounded-full bg-accent" />
                  ) : null}
                </span>
                {!collapsed && <span className="flex-1 truncate">{item.label}</span>}
                {!collapsed && badge > 0 ? (
                  <span className="grid h-5 min-w-[1.25rem] place-items-center rounded-full bg-accent-soft px-1.5 text-[11px] font-semibold tabular-nums text-accent">
                    {badgeLabel}
                  </span>
                ) : null}
              </Link>
            )
          })}
        </nav>

        {!collapsed && canReadProjects && (
          <>
            {groupLabel(
              'Projects',
              canCreateProjects ? (
                <button
                  type="button"
                  onClick={() => router.push('/projects/add')}
                  className="grid h-6 w-6 place-items-center rounded-full text-ink-2 transition-colors hover:bg-canvas hover:text-ink"
                  title="New project"
                  aria-label="New project"
                >
                  <Plus className="h-3.5 w-3.5" strokeWidth={2} />
                </button>
              ) : null
            )}
            <div className="px-1 pb-2">
              <WorkspaceSwitcher ws={ws} />
            </div>
            {loadingProjects ? (
              <div className="flex justify-center py-4">
                <LoadingSpinner size="sm" />
              </div>
            ) : projects.length === 0 ? (
              <p className="px-3 py-2 text-xs text-ink-3">No projects yet</p>
            ) : (
              <div className="space-y-0.5">
                {displayedProjects.map((project) => {
                  const slugPath = project.slug || project.id
                  const routeActive = pathname.startsWith(`/projects/${slugPath}`)
                  const health = getProjectHealthStyles(project)
                  return (
                    <button
                      key={project.id}
                      type="button"
                      onClick={() => router.push(`/projects/${slugPath}`)}
                      title={`${health.label} · ${project.progress ?? 0}% complete`}
                      className={navRowClass(routeActive)}
                    >
                      <span className="grid h-[18px] w-[18px] shrink-0 place-items-center rounded-full bg-accent-soft text-[10px] font-semibold text-accent">
                        {(project.name || 'P').charAt(0).toUpperCase()}
                      </span>
                      <span className="flex-1 truncate text-left">{project.name}</span>
                    </button>
                  )
                })}
                {projects.length > 4 && (
                  <button
                    type="button"
                    onClick={() => setShowAllProjects(!showAllProjects)}
                    className="flex w-full items-center gap-3 rounded-full px-3 py-2 text-xs font-medium text-ink-3 transition-colors hover:bg-canvas/70 hover:text-ink"
                  >
                    {showAllProjects ? 'Show less' : 'Show more'}
                  </button>
                )}
                <Link
                  href="/projects"
                  className="flex w-full items-center gap-3 rounded-full px-3 py-2 text-xs font-medium text-accent transition-colors hover:bg-canvas/70"
                >
                  All projects
                  <ChevronRight className="ml-auto h-3.5 w-3.5" />
                </Link>
              </div>
            )}
          </>
        )}

        {!collapsed && (
          <>
            {groupLabel('Tools')}
            <div className="space-y-0.5">
              {visiblePmTools.map((item, index) => {
                const Icon = item.icon
                const active = isPmToolActive(item)
                return (
                  <Link key={index} href={item.href} className={navRowClass(active)}>
                    <Icon className={navIconClass(active)} strokeWidth={1.75} />
                    <span className="flex-1 truncate">{item.label}</span>
                  </Link>
                )
              })}
            </div>
          </>
        )}
      </div>
    </div>
  )
}
