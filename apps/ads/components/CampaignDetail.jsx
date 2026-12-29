'use client'

import { useState } from 'react'
import Link from 'next/link'
import { Badge, Button, Card, EmptyState, KPICard, TabsWithActions, PageSkeleton } from '@webfudge/ui'
import { Pause, Pencil, Play } from 'lucide-react'
import { DataTable, KpiRow, NameCell, Notice, Page, StatusBadge, TestModeNotice } from './shared'
import { adsApi } from '../lib/api'
import { useLoad } from '../lib/useLoad'
import { useAdsRole } from '../lib/useAdsRole'
import { AD_STATUS, CAMPAIGN_STATUS, OBJECTIVE_LABEL, RESULT_LABEL } from '../lib/constants'
import { compact, money, pct, shortDate, times } from '../lib/format'

export default function CampaignDetail({ id }) {
  const { can } = useAdsRole()
  const c = useLoad(() => adsApi.campaigns.get(id).then((r) => r.data), [id])
  const [tab, setTab] = useState('adsets')
  const [err, setErr] = useState('')
  const camp = c.data

  async function act(action) {
    setErr('')
    try { await adsApi.campaigns.action(id, action); await c.reload() } catch (e) { setErr(e.message) }
  }
  async function publish() {
    setErr('')
    try { await adsApi.campaigns.publish(id); await c.reload() } catch (e) {
      const issues = e.details?.issues
      setErr(issues?.length ? `${e.message} ${issues.map((i) => `${i.where}: ${i.message}`).join(' ')}` : e.message)
    }
  }

  if (c.error && !camp) return <Page title="Campaign" breadcrumb={[{ label: 'Campaigns', href: '/campaigns' }, { label: 'Not found' }]} showBack><Notice tone="error">{c.error}</Notice></Page>
  if (!camp) return <Page title="Campaign" breadcrumb={[{ label: 'Campaigns', href: '/campaigns' }, { label: 'Campaign' }]} showBack><PageSkeleton label="Loading campaign" /></Page>

  const m = camp.metrics
  const edit = can('campaigns.edit') && !['archived', 'completed'].includes(camp.status)
  const adSetRows = camp.adSets
  const adRows = camp.ads
  const setName = (sid) => camp.adSets.find((s) => s.id === sid)?.name || ''

  const adSetCols = [
    { key: 'name', title: 'Ad set', render: (v, s) => <NameCell title={v} subtitle={(s.placements || []).map((p) => p.replace(/_/g, ' ')).join(', ')} /> },
    { key: 'status', title: 'Status', render: (v) => <StatusBadge map={AD_STATUS} status={v} /> },
    { key: 'audience', title: 'Audience', render: (v, s) => v?.name || `${(s.targeting?.countries || []).join(', ')} · ${s.targeting?.ageMin}-${s.targeting?.ageMax}` },
    { key: 'dailyBudget', title: 'Daily budget', render: (v) => (v ? money(v) : '–') },
    { key: 'spend', title: 'Spend (30d)', render: (_, s) => (s.metrics ? money(s.metrics.spend, 'INR', { short: true }) : '–') },
    { key: 'results', title: 'Results', render: (_, s) => (s.metrics ? compact(s.metrics.results) : '–') },
  ]
  const adCols = [
    { key: 'name', title: 'Ad', render: (v, a) => <NameCell title={v} subtitle={a.headline} /> },
    { key: 'status', title: 'Status', render: (v, a) => (<div className="flex items-center gap-2"><StatusBadge map={AD_STATUS} status={v} />{a.rejectionReason ? <span className="text-xs text-rose-ink">{a.rejectionReason}</span> : null}</div>) },
    { key: 'adSet', title: 'Ad set', render: (v) => <span className="text-ink-2">{setName(v)}</span> },
    { key: 'creative', title: 'Creative', render: (v) => v?.name || '–' },
    { key: 'spend', title: 'Spend (30d)', render: (_, a) => (a.metrics ? money(a.metrics.spend, 'INR', { short: true }) : '–') },
    { key: 'results', title: 'Results', render: (_, a) => (a.metrics ? compact(a.metrics.results) : '–') },
  ]

  return (
    <Page
      breadcrumb={[{ label: 'Campaigns', href: '/campaigns' }, { label: camp.name }]}
      showBack
      title={camp.name}
      subtitle={`${OBJECTIVE_LABEL[camp.objective]} · ${camp.account?.name || ''}`}
      actions={edit ? (
        <div className="flex items-center gap-2">
          <Button as={Link} href={`/campaigns/${id}/edit`} variant="secondary" rounded="pill"><Pencil className="mr-2 h-4 w-4" />Edit</Button>
          {camp.status === 'active' && <Button variant="secondary" rounded="pill" onClick={() => act('pause')}><Pause className="mr-2 h-4 w-4" />Pause</Button>}
          {camp.status === 'paused' && <Button variant="secondary" rounded="pill" onClick={() => act('resume')}><Play className="mr-2 h-4 w-4" />Resume</Button>}
          {['draft', 'error'].includes(camp.status) && <Button rounded="pill" onClick={publish}>Publish</Button>}
        </div>
      ) : null}
    >
      <TestModeNotice />
      <Notice tone="error">{err}</Notice>
      {camp.lastError && <Notice tone="error">{camp.lastError}</Notice>}
      <div className="flex flex-wrap items-center gap-2 text-sm text-ink-2">
        <StatusBadge map={CAMPAIGN_STATUS} status={camp.status} />
        <span>{camp.budget ? `${money(camp.budget)} ${camp.budgetType === 'daily' ? 'a day' : 'in total'}` : 'No budget set'}</span>
        <span>·</span>
        <span>{shortDate(camp.startDate)} to {camp.endDate ? shortDate(camp.endDate) : 'no end date'}</span>
        {camp.externalId?.startsWith('mock_') && <Badge variant="warning">Test mode</Badge>}
      </div>
      <KpiRow>
        <KPICard title="Spend (30 days)" value={m ? money(m.spend, 'INR', { short: true }) : '–'} subtitle={m ? `${compact(m.impressions)} impressions` : 'No data yet'} />
        <KPICard title={RESULT_LABEL[camp.objective]} value={m ? compact(m.results) : '–'} subtitle={m?.costPerResult ? `${money(m.costPerResult)} each` : undefined} />
        <KPICard title="Click-through rate" value={m ? pct(m.ctr) : '–'} subtitle={m ? `${compact(m.clicks)} clicks` : undefined} />
        <KPICard title="ROAS" value={m?.roas ? times(m.roas) : '–'} subtitle={m?.roas ? `${money(m.revenue, 'INR', { short: true })} revenue` : 'Sales campaigns only'} />
      </KpiRow>
      <TabsWithActions variant="pill" tabs={[{ key: 'adsets', label: 'Ad sets', badge: adSetRows.length }, { key: 'ads', label: 'Ads', badge: adRows.length }]} activeTab={tab} onTabChange={setTab} />
      {tab === 'adsets' ? (
        <DataTable columns={adSetCols} rows={adSetRows} empty={<EmptyState title="No ad sets yet" description="Edit the campaign to add one." />} />
      ) : (
        <DataTable columns={adCols} rows={adRows} empty={<EmptyState title="No ads yet" description="Edit the campaign to add an ad." />} />
      )}
      {camp.notes ? <Card title="Notes"><p className="whitespace-pre-wrap text-sm text-ink-2">{camp.notes}</p></Card> : null}
    </Page>
  )
}
