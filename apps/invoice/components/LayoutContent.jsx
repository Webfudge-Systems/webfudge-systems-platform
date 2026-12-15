'use client'

import { WorkspaceLayoutContent } from '@webfudge/ui'
import { useAuth } from '@webfudge/auth'
import { usePathname } from 'next/navigation'
import InvoiceSidebar from './InvoiceSidebar'
import { INVOICE_SITE } from '../lib/site'
import { IS_SAAS } from '../lib/platform'
import { useInvoiceRole } from '../lib/useInvoiceRole'

const PUBLIC_PATHS = ['/unauthorized']

export default function LayoutContent({ children }) {
  const pathname = usePathname()
  const { role } = useInvoiceRole()
  const { isAuthenticated } = useAuth()

  // Invoice is SaaS only; an Internal deployment must never serve it.
  if (!IS_SAAS) {
    return (
      <div className="flex min-h-screen items-center justify-center p-6 text-center">
        <p className="max-w-sm text-sm text-gray-600 dark:text-neutral-400">
          {INVOICE_SITE.name} is only available on the Webfudge SaaS platform.
        </p>
      </div>
    )
  }

  const isPublic = PUBLIC_PATHS.includes(pathname)
  const canView = isPublic || !isAuthenticated || Boolean(role)

  return (
    <WorkspaceLayoutContent
      sidebar={InvoiceSidebar}
      sidebarBehavior="collapse"
      sidebarBranding={{
        logoPath: INVOICE_SITE.logoPath,
        productName: INVOICE_SITE.name,
        companyName: INVOICE_SITE.brandName,
        homeHref: '/',
      }}
      appName={INVOICE_SITE.name}
      showPwa={false}
      saasApp="invoice"
      canView={canView}
      deniedTitle="Access denied"
      deniedDescription="Your role does not have access to Fudge Invoice."
    >
      {children}
    </WorkspaceLayoutContent>
  )
}
