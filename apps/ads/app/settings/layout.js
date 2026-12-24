'use client'

import { usePathname, useRouter } from 'next/navigation'
import { TabsWithActions } from '@webfudge/ui'
import { AccessNote, Page } from '../../components/shared'
import { SETTINGS_TABS } from '../../components/nav'
import { useAdsRole } from '../../lib/useAdsRole'

/** One header and tab row for every settings screen. */
export default function SettingsLayout({ children }) {
  const pathname = usePathname()
  const router = useRouter()
  const { can } = useAdsRole()
  if (!can('settings')) return <AccessNote title="Settings">Only admins and owners can open settings.</AccessNote>
  return (
    <Page breadcrumb={[{ label: 'Settings', href: '/settings' }, { label: SETTINGS_TABS.find((t) => t.key === pathname)?.label || 'Ad accounts' }]} title="Settings" subtitle="Ad accounts, plan and team for your workspace.">
      <TabsWithActions variant="pill" tabs={SETTINGS_TABS} activeTab={pathname} onTabChange={(href) => router.push(href)} />
      <div className="w-full">{children}</div>
    </Page>
  )
}
