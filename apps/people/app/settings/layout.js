'use client'

import { usePathname, useRouter } from 'next/navigation'
import { TabsWithActions } from '@webfudge/ui'
import { SETTINGS_TABS } from '../../components/nav'
import { Page, screen } from '../../components/shared'

/** One header and tab row for every settings screen. */
function SettingsLayout({ children }) {
  const pathname = usePathname()
  const router = useRouter()
  return (
    <Page breadcrumb={[{ label: 'Settings', href: '/settings' }, { label: SETTINGS_TABS.find((t) => t.key === pathname)?.label || 'Work week' }]} title="Settings" subtitle="How time, leave and pay work in your organization.">
      <TabsWithActions variant="pill" tabs={SETTINGS_TABS} activeTab={pathname} onTabChange={(href) => router.push(href)} />
      {children}
    </Page>
  )
}

export default screen('settings', 'Settings', SettingsLayout)
