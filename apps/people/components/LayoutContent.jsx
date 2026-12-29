'use client'

import { WorkspaceLayoutContent } from '@webfudge/ui'
import PeopleSidebar from './PeopleSidebar'
import { PEOPLE_SITE } from '../lib/site'
import { IS_SAAS } from '../lib/platform'
import { ViewerProvider } from '../lib/viewer'

export default function LayoutContent({ children }) {
  // Fudge People is SaaS only; an Internal deployment must never serve it.
  if (!IS_SAAS) {
    return (
      <div className="flex min-h-screen items-center justify-center p-6 text-center">
        <p className="max-w-sm text-sm text-ink-2">{PEOPLE_SITE.name} is only available on the Webfudge SaaS platform.</p>
      </div>
    )
  }

  // Everyone in the organization has at least their own space; the server decides the rest (lib/viewer.jsx).
  return (
    <ViewerProvider>
      <WorkspaceLayoutContent
        sidebar={PeopleSidebar}
        sidebarBehavior="hide"
        sidebarBranding={{
          logoPath: PEOPLE_SITE.logoPath,
          productName: PEOPLE_SITE.name,
          companyName: PEOPLE_SITE.brandName,
          homeHref: '/',
        }}
        appName={PEOPLE_SITE.name}
        showPwa={false}
        saasApp="people"
        canView
      >
        {children}
      </WorkspaceLayoutContent>
    </ViewerProvider>
  )
}
