'use client'

import { useEffect, useRef, useState } from 'react'
import { usePathname, useRouter } from 'next/navigation'
import { useAuth } from '@webfudge/auth'
import { PageLoader, ShellSkeleton } from '../../feedback'
import { beginEntering, beginHandover, useIsomorphicLayoutEffect } from '../../hooks/useMotion'
import { RouteProgress } from './RouteProgress'
import { WorkspaceTopBar } from './WorkspaceTopBar'
import { getAppUrl } from '@webfudge/utils'
import { IS_SAAS_PLATFORM } from '../../components/SaasAccessGate'

export function AppShell({
  children,
  sidebar: Sidebar,
  loginPath = '/login',
  unauthorizedPath = '/unauthorized',
  loadingMessage = 'Loading...',
  redirectingMessage = 'Redirecting to login...',
  /** 'collapse' narrows the sidebar; 'hide' removes it entirely with a top bar to reopen. */
  sidebarBehavior = 'collapse',
  /** Shown in the top bar when sidebar is hidden (logo + label). */
  sidebarBranding,
  /** 'dark' when the app's sidebar is dark (Connect), so its loading outline matches. */
  sidebarTone = 'light',
}) {
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false)
  const [sidebarHidden, setSidebarHidden] = useState(false)
  const isHideMode = sidebarBehavior === 'hide'
  const { isAuthenticated, loading } = useAuth()
  const pathname = usePathname()
  const router = useRouter()
  const stageRef = useRef(null)
  const outlineShown = useRef(false)

  const isLoginPage = pathname === loginPath
  const isUnauthorizedPage = pathname === unauthorizedPath

  // SaaS: one sign-in for every app lives in Webfudge Accounts; come back here afterwards.
  const redirectToAccounts = IS_SAAS_PLATFORM && !loading && !isAuthenticated && !isUnauthorizedPage

  useEffect(() => {
    if (redirectToAccounts) {
      const back = isLoginPage ? window.location.origin : window.location.href
      window.location.replace(`${getAppUrl('accounts')}/login?next=${encodeURIComponent(back)}`)
      return
    }
    if (IS_SAAS_PLATFORM && isLoginPage && !loading && isAuthenticated) {
      router.replace('/')
      return
    }
    if (!loading && !isAuthenticated && !isLoginPage && !isUnauthorizedPage) {
      router.push(loginPath)
    }
  }, [redirectToAccounts, isAuthenticated, loading, isLoginPage, isUnauthorizedPage, router, loginPath])

  // On a phone the sidebar would leave no room for the page: it starts closed, and closes once a page is chosen.
  useIsomorphicLayoutEffect(() => {
    if (window.innerWidth >= 768) return
    setSidebarHidden(true)
    setSidebarCollapsed(true)
  }, [pathname])

  // Each new page's blocks arrive one after another; menus and panels opened later appear at once.
  useIsomorphicLayoutEffect(() => {
    if (loading) {
      outlineShown.current = true
      return
    }
    if (!stageRef.current) return
    if (outlineShown.current) beginHandover(stageRef.current)
    else beginEntering(stageRef.current)
    outlineShown.current = false
  }, [pathname, loading, isAuthenticated])

  if (loading && !isLoginPage && !isUnauthorizedPage) {
    return <ShellSkeleton label={loadingMessage} tone={sidebarTone} />
  }

  if (loading || redirectToAccounts || (IS_SAAS_PLATFORM && isLoginPage)) {
    return <PageLoader />
  }

  if (isLoginPage || isUnauthorizedPage) {
    return <>{children}</>
  }

  if (isAuthenticated) {
    const showSidebar = Sidebar && (!isHideMode || !sidebarHidden)

    return (
      <div className="flex h-screen h-dvh overflow-hidden bg-canvas flex-col">
        <RouteProgress />
        {isHideMode && sidebarHidden ? (
          <WorkspaceTopBar
            onOpenSidebar={() => setSidebarHidden(false)}
            branding={sidebarBranding}
          />
        ) : null}
        <div className="flex flex-1 min-h-0 overflow-hidden">
          {showSidebar ? (
            <Sidebar
              collapsed={isHideMode ? false : sidebarCollapsed}
              onToggle={
                isHideMode
                  ? () => setSidebarHidden(true)
                  : () => setSidebarCollapsed((value) => !value)
              }
            />
          ) : null}
          <main ref={stageRef} data-stage className="flex-1 min-w-0 overflow-y-auto overflow-x-hidden bg-canvas">
            {children}
          </main>
        </div>
      </div>
    )
  }

  return <PageLoader message={redirectingMessage} />
}

export default AppShell
