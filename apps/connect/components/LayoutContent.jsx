'use client'

import { WorkspaceLayoutContent } from '@webfudge/ui'
import { useAuth } from '@webfudge/auth'
import { usePathname } from 'next/navigation'
import ConnectSidebar from './ConnectSidebar'
import { CONNECT_SITE } from '../lib/site'
import { IS_SAAS } from '../lib/platform'
import { useConnectRole } from '../lib/useConnectRole'

const PUBLIC_PATHS = ['/unauthorized']

export default function LayoutContent({ children }) {
  const pathname = usePathname()
  const { role } = useConnectRole()
  const { isAuthenticated } = useAuth()

  // Connect is SaaS only; an Internal deployment must never serve it.
  if (!IS_SAAS) {
    return (
      <div className="flex min-h-screen items-center justify-center p-6 text-center">
        <p className="max-w-sm text-sm text-gray-600 dark:text-neutral-400">
          {CONNECT_SITE.name} is only available on the Webfudge SaaS platform.
        </p>
      </div>
    )
  }

  const isPublic = PUBLIC_PATHS.includes(pathname)
  const canView = isPublic || !isAuthenticated || Boolean(role)

  return (
    <WorkspaceLayoutContent
      sidebar={ConnectSidebar}
      sidebarBehavior="collapse"
      sidebarBranding={{
        logoPath: CONNECT_SITE.logoPath,
        productName: CONNECT_SITE.name,
        companyName: CONNECT_SITE.brandName,
        homeHref: '/',
      }}
      appName={CONNECT_SITE.name}
      showPwa={false}
      saasApp="connect"
      canView={canView}
      deniedTitle="Access denied"
      deniedDescription="Your role does not have access to Fudge Connect."
    >
      {children}
    </WorkspaceLayoutContent>
  )
}
