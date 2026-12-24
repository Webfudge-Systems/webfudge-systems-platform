'use client'

import { useMemo, useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { Button, EmptyState, KPICard, SelectField, TabsWithActions } from '@webfudge/ui'
import { Megaphone, Pause, Play, Plus, Trash2 } from 'lucide-react'
import { AccessNote, DataTable, KpiRow, NameCell, Notice, Page, RowAction, StatusBadge, TestModeNotice } from './shared'
import { adsApi } from '../lib/api'
import { useLoad } from '../lib/useLoad'
import { useAdsRole } from '../lib/useAdsRole'
import { CAMPAIGN_STATUS, OBJECTIVES, OBJECTIVE_LABEL } from '../lib/constants'
import { compact, money, shortDate, times } from '../lib/format'

const TABS = [['all', 'All'], ['active', 'Active'], ['paused', 'Paused'], ['draft', 'Draft'], ['scheduled', 'Scheduled'], ['error', 'Needs attention']]

export default function CampaignsApp() {
  const router = useRouter()
  const { can } = useAdsRole()
  const list = useLoad(() => adsApi.campaigns.list({ pageSize: 200 }).then((r) => r.data), [])
  const accounts = useLoad(() => adsApi.accounts.list().then((r) => r.data), [])
  const [tab, setTab] = useState('all')
  const [search, setSearch] = useState('')
  const [objective, setObjective] = useState('')
  const [accountId, setAccountId] = useState('')
  const [err, setErr] = useState('')

  const all = useMemo(() => (list.data || []).filter((c) => c.status !== 'archived'), [list.data])
  const shown = useMemo(() => {
    const term = search.trim().toLowerCase()
    return all.filter((c) => (tab === 'all' || c.status === tab) && (!objective || c.objective === objective) && (!accountId || String(c.account?.id) === accountId) && (!term || c.name.toLowerCase().includes(term)))
  }, [all, tab, search, objective, accountId])
  const count = (k) => all.filter((c) => c.status === k).length
  const spend = all.reduce((n, c) => n + (c.metrics?.spend || 0), 0)
  const results = all.reduce((n, c) => n + (c.metrics?.results || 0), 0)
  const edit = can('campaigns.edit')
  const noAccount = accounts.data && !accounts.data.some((a) => a.status !== 'disconnected')

  if (!can('campaigns')) return <AccessNote title="Campaigns">Your role cannot see campaigns.</AccessNote>

  const act = async (c, action) => {
    setErr('')
    try { await adsApi.campaigns.action(c.id, action); await list.reload() } catch (e) { setErr(e.message) }
  }
  const remove = async (c) => {
    if (!window.confirm(`Delete ${c.name}?`)) return
    setErr('')
    try { await adsApi.campaigns.remove(c.id); await list.reload() } catch (e) { setErr(e.message) }
  }

  const columns = [
    { key: 'name', title: 'Campaign', render: (v, c) => <NameCell title={v} subtitle={`${OBJECTIVE_LABEL[c.objective]} · ${c.account?.name || ''}`} /> },
    { key: 'status', title: 'Status', render: (v) => <StatusBadge map={CAMPAIGN_STATUS} status={v} /> },
    { key: 'budget', title: 'Budget', render: (v, c) => (v ? `${money(v)} ${c.budgetType === 'daily' ? '/ day' : 'total'}` : '–') },
    { key: 'spend', title: 'Spend (30d)', render: (_, c) => (c.metrics ? money(c.metrics.spend, 'INR', { short: true }) : '–') },
    { key: 'results', title: 'Results', render: (_, c) => (c.metrics ? compact(c.metrics.results) : '–') },
    { key: 'cpr', title: 'Cost per result', render: (_, c) => (c.metrics?.costPerResult ? money(c.metrics.costPerResult) : '–') },
    { key: 'roas', title: 'ROAS', render: (_, c) => (c.metrics?.roas ? times(c.metrics.roas) : '–') },
    { key: 'startDate', title: 'Starts', render: (v) => <span className="text-ink-2">{shortDate(v)}</span> },
    {
      key: 'actions', title: '',
      render: (_, c) => (edit ? (
        <div className="flex justify-end gap-1">
          {c.status === 'active' && <RowAction label={`Pause ${c.name}`} icon={Pause} onClick={() => act(c, 'pause')} />}
          {c.status === 'paused' && <RowAction label={`Resume ${c.name}`} icon={Play} onClick={() => act(c, 'resume')} />}
          {['draft', 'error'].includes(c.status) && <RowAction label={`Delete ${c.name}`} icon={Trash2} danger onClick={() => remove(c)} />}
        </div>
      ) : null),
    },
  ]

  return (
    <Page
      breadcrumb={[{ label: 'Campaigns' }]}
      title="Campaigns"
      subtitle="Every campaign across your connected ad accounts."
      actions={edit ? <Button as={Link} href="/campaigns/new" rounded="pill" disabled={noAccount}><Plus className="mr-2 h-4 w-4" />New campaign</Button> : null}
    >
      <TestModeNotice />
      {noAccount && <Notice>Connect an ad account under Ad accounts to create campaigns.</Notice>}
      <Notice tone="error">{err || list.error}</Notice>
      <KpiRow>
        <KPICard title="Campaigns" value={all.length} subtitle={`${count('draft')} in draft`} />
        <KPICard title="Active" value={count('active')} subtitle={`${count('paused')} paused`} />
        <KPICard title="Spend (30 days)" value={money(spend, 'INR', { short: true })} subtitle="All campaigns" />
        <KPICard title="Results (30 days)" value={compact(results)} subtitle="All objectives" />
      </KpiRow>
      <TabsWithActions
        variant="pill"
        tabs={TABS.map(([key, label]) => ({ key, label, badge: key === 'all' ? all.length : count(key) }))}
        activeTab={tab}
        onTabChange={setTab}
        showSearch
        searchQuery={search}
        onSearchChange={setSearch}
        searchPlaceholder="Search campaigns"
        showAdd={edit && !noAccount}
        addHref="/campaigns/new"
        addTitle="New campaign"
      />
      <div className="flex flex-wrap gap-3">
        <SelectField className="w-48" aria-label="Objective" value={objective} onChange={(e) => setObjective(e.target.value)}>
          <option value="">All objectives</option>
          {OBJECTIVES.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
        </SelectField>
        {(accounts.data || []).length > 1 && (
          <SelectField className="w-56" aria-label="Ad account" value={accountId} onChange={(e) => setAccountId(e.target.value)}>
            <option value="">All ad accounts</option>
            {accounts.data.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
          </SelectField>
        )}
      </div>
      <DataTable
        columns={columns}
        rows={shown}
        loading={list.loading && !list.data}
        onRowClick={(c) => router.push(`/campaigns/${c.id}`)}
        empty={<EmptyState icon={Megaphone} title="No campaigns here" description={all.length ? 'Try another tab or clear the filters.' : 'Create your first campaign with the guided form.'} action={edit && !all.length && !noAccount ? <Button as={Link} href="/campaigns/new" rounded="pill">New campaign</Button> : null} />}
      />
    </Page>
  )
}
