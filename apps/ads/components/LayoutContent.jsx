'use client'

import { WorkspaceLayoutContent } from '@webfudge/ui'
import { useAuth } from '@webfudge/auth'
import { usePathname } from 'next/navigation'
import AdsSidebar from './AdsSidebar'
import { ADS_SITE } from '../lib/site'
import { IS_SAAS } from '../lib/platform'
import { useAdsRole } from '../lib/useAdsRole'

const PUBLIC_PATHS = ['/unauthorized']

export default function LayoutContent({ children }) {
  const pathname = usePathname()
  const { role } = useAdsRole()
  const { isAuthenticated } = useAuth()

  // Fudge Ads is SaaS only; an Internal deployment must never serve it.
  if (!IS_SAAS) {
    return (
      <div className="flex min-h-screen items-center justify-center p-6 text-center">
        <p className="max-w-sm text-sm text-ink-2">{ADS_SITE.name} is only available on the Webfudge SaaS platform.</p>
      </div>
    )
  }

  const isPublic = PUBLIC_PATHS.includes(pathname)
  const canView = isPublic || !isAuthenticated || Boolean(role)

  return (
    <WorkspaceLayoutContent
      sidebar={AdsSidebar}
      sidebarBehavior="hide"
      sidebarBranding={{
        logoPath: ADS_SITE.logoPath,
        productName: ADS_SITE.name,
        companyName: ADS_SITE.brandName,
        homeHref: '/',
      }}
      appName={ADS_SITE.name}
      showPwa={false}
      saasApp="ads"
      canView={canView}
      deniedTitle="Access denied"
      deniedDescription="Your role does not have access to Fudge Ads."
    >
      {children}
    </WorkspaceLayoutContent>
  )
}
