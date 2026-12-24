'use client'

import { Badge, Button, Card, KPICard } from '@webfudge/ui'
import { getAppUrl } from '@webfudge/utils'
import { usePlan } from '@webfudge/ui'
import { KpiRow } from '../../../components/shared'
import { useAdsRole } from '../../../lib/useAdsRole'

const FEATURES = [
  ['Campaigns, creatives, audiences and reports', 'All plans'],
  ['Leads sent to Grow', 'All plans'],
  ['Report breakdowns by age, gender, placement or network and device', 'Business'],
  ['Lookalike audiences', 'Business'],
]

export default function BillingPage() {
  const plan = usePlan('ads')
  const { can } = useAdsRole()
  const used = plan.usage?.adAccounts ?? 0
  const max = plan.limits?.adAccounts
  return (
    <div className="space-y-6">
      <KpiRow>
        <KPICard title="Plan" value={plan.internal ? 'Internal' : plan.tierLabel || '–'} subtitle="Fudge Ads" />
        <KPICard title="Ad accounts" value={max ? `${used} of ${max}` : used} subtitle="Connected now" />
        <KPICard title="Team members" value={plan.limits?.users ? `${plan.usage?.users ?? 0} of ${plan.limits.users}` : plan.usage?.users ?? 0} subtitle="With access to Ads" />
        <KPICard title="Ad spend" value="Billed by the platform" subtitle="Fudge Ads never charges for ads" />
      </KpiRow>
      <Card title="What your plan includes" subtitle="Ad spend is paid to Meta or Google directly. This is only the Fudge Ads subscription.">
        <ul className="divide-y divide-line">
          {FEATURES.map(([label, tier]) => (
            <li key={label} className="flex items-center justify-between gap-4 py-3 text-sm">
              <span className="text-ink">{label}</span>
              <Badge variant={tier === 'Business' ? (plan.features?.includes('ads.breakdowns') || plan.internal ? 'success' : 'warning') : 'success'}>{tier === 'Business' && !(plan.features?.includes('ads.breakdowns') || plan.internal) ? 'Business plan' : 'Included'}</Badge>
            </li>
          ))}
        </ul>
        {can('billing') ? (
          <div className="mt-4"><Button as="a" href={`${getAppUrl('accounts')}/billing?app=ads`} rounded="pill">Manage plan</Button></div>
        ) : (
          <p className="mt-4 text-sm text-ink-2">Only the workspace owner can change the plan.</p>
        )}
      </Card>
    </div>
  )
}
