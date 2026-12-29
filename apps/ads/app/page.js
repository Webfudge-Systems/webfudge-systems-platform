'use client'

import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useAuth } from '@webfudge/auth'
import { Button, Card, EmptyState, KPICard, PinnedLineChart, ChartSkeleton } from '@webfudge/ui'
import { Check, ChevronRight, ImageIcon, Megaphone, PlugZap, UserPlus, Users } from 'lucide-react'
import { DataTable, KpiRow, NameCell, Notice, Page, TestModeNotice } from '../components/shared'
import { adsApi } from '../lib/api'
import { useLoad } from '../lib/useLoad'
import { useAdsRole } from '../lib/useAdsRole'
import { compact, delta, money, shortDate, thinLabels, times } from '../lib/format'

function greeting() {
  const h = new Date().getHours()
  if (h < 12) return 'Good morning'
  if (h < 18) return 'Good afternoon'
  return 'Good evening'
}

export default function HomePage() {
  const { user } = useAuth()
  const { can } = useAdsRole()
  const router = useRouter()
  const { data, error, loading } = useLoad(() => adsApi.overview().then((r) => r.data), [])
  const name = user?.firstName || user?.username
  const t = data?.totals
  const p = data?.previous
  const series = data?.series || []
  const trend = (key) => (series.length > 1 ? series.map((d) => d[key]) : undefined)

  const steps = [
    { done: data?.setup.accountConnected, href: '/accounts', icon: PlugZap, area: 'accounts', title: 'Connect an ad account', text: 'Link your Meta or Google ad account so campaigns and numbers appear here.' },
    { done: data?.setup.creativeAdded, href: '/creatives', icon: ImageIcon, area: 'creatives', title: 'Add a creative', text: 'Upload the images and videos your ads will use.' },
    { done: data?.setup.audienceAdded, href: '/audiences', icon: Users, area: 'audiences', title: 'Save an audience', text: 'Describe who should see your ads.' },
    { done: data?.setup.campaignPublished, href: '/campaigns/new', icon: Megaphone, area: 'campaigns.edit', title: 'Publish your first campaign', text: 'The guided form checks everything before it goes live.' },
    { done: data ? data.unpushedLeads === 0 && data.setup.campaignPublished : false, href: '/leads', icon: UserPlus, area: 'leads', title: 'Send leads to Grow', text: data?.unpushedLeads ? `${data.unpushedLeads} new lead${data.unpushedLeads === 1 ? '' : 's'} waiting.` : 'New leads from your forms land in Grow.' },
  ].filter((s) => can(s.area))

  const columns = [
    { key: 'name', title: 'Campaign', render: (v) => <NameCell title={v} /> },
    { key: 'spend', title: 'Spend', render: (v) => money(v, 'INR', { short: true }) },
    { key: 'results', title: 'Results', render: (v) => compact(v) },
    { key: 'costPerResult', title: 'Cost per result', render: (v) => (v ? money(v) : '–') },
    { key: 'roas', title: 'ROAS', render: (v) => (v ? times(v) : '–') },
  ]

  return (
    <Page title={name ? `${greeting()}, ${name}` : greeting()} subtitle="How your ads did over the last 30 days.">
      <TestModeNotice />
      <Notice tone="error">{error}</Notice>
      <KpiRow>
        <KPICard onClick={() => router.push('/reports')} title="Spend" value={t ? money(t.spend, 'INR', { short: true }) : '–'} change={t && p ? delta(t.spend, p.spend)?.text : undefined} changeType="increase" trend={trend('spend')} />
        <KPICard onClick={() => router.push('/reports')} title="Results" value={t ? compact(t.results) : '–'} change={t && p ? delta(t.results, p.results)?.text : undefined} changeType={delta(t?.results, p?.results)?.type} trend={trend('results')} />
        <KPICard onClick={() => router.push('/reports')} title="Cost per result" value={t?.costPerResult ? money(t.costPerResult) : '–'} change={t && p ? delta(t.costPerResult, p.costPerResult, { inverse: true })?.text : undefined} changeType={delta(t?.costPerResult, p?.costPerResult, { inverse: true })?.type} trend={trend('costPerResult')} />
        <KPICard onClick={() => router.push('/reports')} title="ROAS" value={t?.roas ? times(t.roas) : '–'} change={t && p ? delta(t.roas, p.roas)?.text : undefined} changeType={delta(t?.roas, p?.roas)?.type} trend={trend('roas')} />
      </KpiRow>

      <div className="grid gap-4 lg:grid-cols-3">
        <Card className="lg:col-span-2" title="Spend per day" subtitle="Across every connected ad account">
          {series.length ? (
            <PinnedLineChart data={thinLabels(series.map((d) => ({ label: shortDate(d.date), value: d.spend })), 'label')} formatValue={(v) => money(v, 'INR', { short: true })} />
          ) : (
            loading ? <ChartSkeleton label="Loading spend" /> : <EmptyState title="No spend yet" description="Connect an ad account to see your daily spend here." action={can('accounts') ? <Button as={Link} href="/accounts" rounded="pill">Connect an ad account</Button> : null} />
          )}
        </Card>
        <Card title="Get set up" subtitle="Each step opens the screen where you do it.">
          <ul className="divide-y divide-line">
            {steps.map((s) => (
              <li key={s.href}>
                <Link href={s.href} className="flex items-center gap-3 rounded-ctl px-2 py-3 hover:bg-canvas">
                  <span className={`grid h-9 w-9 shrink-0 place-items-center rounded-full ${s.done ? 'bg-sage text-sage-ink' : 'bg-accent-soft text-accent'}`}>
                    {s.done ? <Check className="h-4 w-4" aria-hidden /> : <s.icon className="h-4 w-4" aria-hidden />}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-sm font-semibold text-ink">{s.title}</span>
                    <span className="block text-xs text-ink-2">{s.text}</span>
                  </span>
                  <ChevronRight className="h-4 w-4 text-ink-3" aria-hidden />
                </Link>
              </li>
            ))}
          </ul>
        </Card>
      </div>

      {data?.topCampaigns?.length ? (
        <div className="space-y-3">
          <h2 className="text-base font-semibold text-ink">Top campaigns</h2>
          <DataTable columns={columns} rows={data.topCampaigns.map((c) => ({ ...c, id: c.key }))} onRowClick={(c) => router.push(`/campaigns/${c.key}`)} />
        </div>
      ) : null}
    </Page>
  )
}
