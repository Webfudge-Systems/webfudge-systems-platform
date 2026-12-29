'use client'

import { useMemo, useState } from 'react'
import { Button, EmptyState, KPICard, TabsWithActions } from '@webfudge/ui'
import { Send, UserPlus } from 'lucide-react'
import { AccessNote, DataTable, KpiRow, NameCell, Notice, Page, StatusBadge, TestModeNotice } from './shared'
import { adsApi } from '../lib/api'
import { useLoad } from '../lib/useLoad'
import { useAdsRole } from '../lib/useAdsRole'
import { LEAD_STATUS } from '../lib/constants'
import { longDate } from '../lib/format'

export default function LeadsApp() {
  const { can } = useAdsRole()
  const list = useLoad(() => adsApi.leads.list({ pageSize: 200 }).then((r) => r.data), [])
  const [tab, setTab] = useState('all')
  const [search, setSearch] = useState('')
  const [err, setErr] = useState('')
  const [ok, setOk] = useState('')
  const [busy, setBusy] = useState(false)
  const all = list.data || []
  const waiting = all.filter((l) => ['new', 'failed'].includes(l.status))
  const shown = useMemo(() => {
    const t = search.trim().toLowerCase()
    return all.filter((l) => (tab === 'all' || l.status === tab) && (!t || [l.name, l.email, l.phone, l.campaign?.name].some((v) => String(v || '').toLowerCase().includes(t))))
  }, [all, tab, search])

  if (!can('leads')) return <AccessNote title="Leads">Your role cannot see leads.</AccessNote>

  async function push() {
    setBusy(true); setErr(''); setOk('')
    try {
      const r = (await adsApi.leads.push(waiting.map((l) => l.id))).data
      setOk(`${r.pushed} new in Grow, ${r.merged} matched an existing contact${r.failed ? `, ${r.failed} failed` : ''}.`)
      await list.reload()
    } catch (e) { setErr(e.code === 'GROW_NOT_AVAILABLE' ? 'Add Fudge Grow to your workspace to receive these leads.' : e.message) } finally { setBusy(false) }
  }

  const columns = [
    { key: 'name', title: 'Lead', render: (v, l) => <NameCell title={v || l.email || 'Unknown'} subtitle={[l.email, l.phone].filter(Boolean).join(' · ')} /> },
    { key: 'campaign', title: 'Campaign', render: (v) => v?.name || '–' },
    { key: 'formName', title: 'Form', render: (v) => <span className="text-ink-2">{v || '–'}</span> },
    { key: 'status', title: 'Status', render: (v) => <StatusBadge map={LEAD_STATUS} status={v} /> },
    { key: 'receivedAt', title: 'Received', render: (v) => <span className="text-ink-2">{longDate(v)}</span> },
  ]

  return (
    <Page
      breadcrumb={[{ label: 'Leads' }]}
      title="Leads"
      subtitle="People who filled in your Meta or Google lead forms."
      actions={can('leads.push') ? <Button loading={Boolean(busy)} rounded="pill" disabled={busy || waiting.length === 0} onClick={push}><Send className="mr-2 h-4 w-4" />{busy ? 'Sending…' : `Send ${waiting.length || ''} to Grow`.replace('  ', ' ')}</Button> : null}
    >
      <TestModeNotice />
      <Notice tone="error">{err || list.error}</Notice>
      <Notice tone="success">{ok}</Notice>
      <KpiRow>
        <KPICard title="Leads" value={all.length} subtitle="All time" />
        <KPICard title="Waiting" value={waiting.length} subtitle="Not in Grow yet" />
        <KPICard title="In Grow" value={all.filter((l) => ['pushed', 'merged'].includes(l.status)).length} subtitle="Sent or matched" />
        <KPICard title="Failed" value={all.filter((l) => l.status === 'failed').length} subtitle="Will retry on send" />
      </KpiRow>
      <TabsWithActions
        variant="pill"
        tabs={[['all', 'All'], ['new', 'New'], ['pushed', 'In Grow'], ['merged', 'Matched'], ['failed', 'Failed']].map(([key, label]) => ({ key, label, badge: key === 'all' ? all.length : all.filter((l) => l.status === key).length }))}
        activeTab={tab} onTabChange={setTab} showSearch searchQuery={search} onSearchChange={setSearch} searchPlaceholder="Search name, email or campaign"
      />
      <DataTable columns={columns} rows={shown} loading={list.loading && !list.data} empty={<EmptyState icon={UserPlus} title="No leads here" description={all.length ? 'Try another tab or search.' : 'Leads from your instant forms will show up here.'} />} />
    </Page>
  )
}
