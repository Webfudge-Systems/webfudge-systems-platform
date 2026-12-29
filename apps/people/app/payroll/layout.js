'use client'

import { usePathname, useRouter } from 'next/navigation'
import { PlanGate, TabsWithActions } from '@webfudge/ui'
import { PAYROLL_TABS } from '../../components/nav'
import { Page, screen } from '../../components/shared'

/** One header and tab row for the payroll lists. A single run has its own header. */
function PayrollLists({ children }) {
  const pathname = usePathname()
  const router = useRouter()
  return (
    <Page title="Payroll" subtitle="Prepare the month, check it, approve it, then pay." breadcrumb={[{ label: 'Pay' }, { label: 'Payroll' }]}>
      <PlanGate feature="people.payroll">
        <div className="space-y-6">
          <TabsWithActions variant="pill" tabs={PAYROLL_TABS} activeTab={pathname} onTabChange={(href) => router.push(href)} />
          {children}
        </div>
      </PlanGate>
    </Page>
  )
}
const Lists = screen('payroll', 'Payroll', PayrollLists)

export default function PayrollLayout({ children }) {
  const pathname = usePathname()
  return PAYROLL_TABS.some((t) => t.key === pathname) ? <Lists>{children}</Lists> : children
}
