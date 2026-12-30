'use client'

import { useState, useEffect, useMemo } from 'react'
import Link from 'next/link'
import { usePathname, useRouter, useSearchParams } from 'next/navigation'
import { IS_SAAS_PLATFORM, SidebarBrandHeader, SidebarGroupLabel, SidebarNavRow, SidebarSectionPanel, SidebarShell, ListSkeleton } from '@webfudge/ui'
import {
  LayoutDashboard,
  CheckSquare,
  Inbox,
  Plus,
  ChevronRight,
  FileText,
  Calendar,
  Gauge,
  Building2,
  PieChart,
  Clock,
  Repeat,
  Sparkles,
  Megaphone,
  Target,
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

  const { inboxCount } = usePmSidebarBadges()
  const [projects, setProjects] = useState([])
  const [loadingProjects, setLoadingProjects] = useState(true)
  const [showAllProjects, setShowAllProjects] = useState(false)
  const [openGroupId, setOpenGroupId] = useState(null)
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

  // Daily pages stay one click away; planning and client pages open from a group, as in Grow.
  const mainNavigationItems = [
    { id: 'dashboard', module: 'dashboard', label: 'Dashboard', icon: LayoutDashboard, href: '/' },
    { id: 'my-tasks', module: 'my_tasks', label: 'My Tasks', icon: CheckSquare, href: '/my-tasks' },
    { id: 'inbox', module: 'inbox', label: 'Inbox', icon: Inbox, href: '/inbox', badge: inboxCount },
    { id: 'timesheets', module: 'tasks', label: 'Timesheets', icon: Clock, href: '/timesheets' },
    {
      id: 'planning',
      label: 'Planning',
      icon: Gauge,
      children: [
        { id: 'capacity', module: 'tasks', label: 'Capacity', icon: Gauge, href: '/capacity' },
        // W20: Fudge Nexa, SaaS only
        { id: 'triage', module: 'tasks', label: 'Smart triage', icon: Sparkles, href: '/triage', saasOnly: true },
        { id: 'goals', module: 'projects', label: 'Goals', icon: Target, href: '/goals' },
      ],
    },
    {
      id: 'clients-group',
      label: 'Clients',
      icon: Building2,
      children: [
        { id: 'clients', module: 'client_accounts', label: 'Client accounts', icon: Building2, href: '/clients/accounts', activePrefix: '/clients' },
        { id: 'retainers', module: 'projects', label: 'Retainers', icon: Repeat, href: '/retainers' },
        // W17 Status Reporter (SaaS only): AI weekly project updates
        { id: 'weekly-updates', module: 'projects', label: 'Weekly updates', icon: Megaphone, href: '/weekly-updates', saasOnly: true },
      ],
    },
    { id: 'reports', module: 'analytics', label: 'Portfolio', icon: PieChart, href: '/analytics' },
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

  const canSeeItem = (item) => {
    if (isHiddenInSaas(item.href)) return false
    if (item.saasOnly && !IS_SAAS_PLATFORM) return false
    if (item.id === 'clients') return canReadClientAccounts()
    return canReadPM(item.module)
  }
  const visibleNavigationItems = mainNavigationItems.flatMap((item) => {
    if (!item.children) return canSeeItem(item) ? [item] : []
    const children = item.children.filter(canSeeItem)
    // A group of one is just an extra click: show the page itself.
    return children.length > 1 ? [{ ...item, children }] : children
  })
  const isItemActive = (item) =>
    item.children ? item.children.some(isItemActive) : isActive(item.activePrefix || item.href)
  const openGroup = visibleNavigationItems.find((item) => item.children && item.id === openGroupId)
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

  const groupLabel = (text, action) => (
    <SidebarGroupLabel collapsed={collapsed} action={action}>
      {text}
    </SidebarGroupLabel>
  )

  return (
    <>
      <SidebarShell collapsed={collapsed}>
        <SidebarBrandHeader logoPath={PM_SITE.logoPath} productName={PM_SITE.name} companyName={PM_SITE.brandName} onToggle={onToggle} collapsed={collapsed} />

        <div className="flex-1 min-h-0 overflow-y-auto overflow-x-hidden px-3 pb-4">
          {groupLabel('Navigate')}
          <nav className="space-y-0.5">
            {visibleNavigationItems.map((item) => (
              <SidebarNavRow
                key={item.id}
                label={item.label}
                icon={item.icon}
                href={item.href}
                onClick={item.children ? () => setOpenGroupId(item.id) : undefined}
                chevron={Boolean(item.children)}
                active={isItemActive(item)}
                badge={item.badge > 0 ? item.badge : 0}
                collapsed={collapsed}
              />
            ))}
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
                <ListSkeleton rows={3} className="px-2" />
              ) : projects.length === 0 ? (
                <p className="px-3 py-2 text-xs text-ink-3">No projects yet</p>
              ) : (
                <div className="space-y-0.5">
                  {displayedProjects.map((project) => {
                    const slugPath = project.slug || project.id
                    const routeActive = pathname.startsWith(`/projects/${slugPath}`)
                    const health = getProjectHealthStyles(project)
                    return (
                      <SidebarNavRow
                        key={project.id}
                        label={project.name}
                        title={`${health.label} · ${project.progress ?? 0}% complete`}
                        active={routeActive}
                        onClick={() => router.push(`/projects/${slugPath}`)}
                        leading={
                          <span className="grid h-[18px] w-[18px] shrink-0 place-items-center rounded-full bg-accent-soft text-[10px] font-semibold text-accent">
                            {(project.name || 'P').charAt(0).toUpperCase()}
                          </span>
                        }
                      />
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
                {visiblePmTools.map((item, index) => (
                  <SidebarNavRow key={index} label={item.label} icon={item.icon} href={item.href} active={isPmToolActive(item)} />
                ))}
              </div>
            </>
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
