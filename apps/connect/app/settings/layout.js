'use client'

import { usePathname, useRouter } from 'next/navigation'
import { TabsWithActions } from '@webfudge/ui'
import ConnectPageHeader from '../../components/ConnectPageHeader'
import { SETTINGS_TABS } from '../../components/nav'

/** One header and tab row for every settings screen. The AI agent lives under Automation, so it has its own title. */
export default function SettingsLayout({ children }) {
  const pathname = usePathname()
  const router = useRouter()
  const agent = pathname === '/settings/ai-agent'
  return (
    <div className="space-y-6 p-4 md:p-6">
      <ConnectPageHeader
        breadcrumb={agent ? [{ label: 'Automation' }, { label: 'AI agent' }] : [{ label: 'Settings', href: '/settings' }, { label: SETTINGS_TABS.find((t) => t.key === pathname)?.label || 'Consent' }]}
        title={agent ? 'AI agent' : 'Settings'}
        subtitle={agent ? 'Teach the assistant what to answer and when to hand over to a person.' : 'Channels, consent and billing for your workspace.'}
      />
      {!agent && <TabsWithActions variant="pill" tabs={SETTINGS_TABS} activeTab={pathname} onTabChange={(href) => router.push(href)} />}
      <div className="w-full">{children}</div>
    </div>
  )
}
