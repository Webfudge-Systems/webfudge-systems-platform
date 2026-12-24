'use client'

import AccountsPanel from '../../components/AccountsPanel'
import { Page, TestModeNotice } from '../../components/shared'

export default function AccountsPage() {
  return (
    <Page breadcrumb={[{ label: 'System' }, { label: 'Ad accounts' }]} title="Ad accounts" subtitle="Connect the ad accounts your team runs campaigns in.">
      <TestModeNotice />
      <AccountsPanel />
    </Page>
  )
}
