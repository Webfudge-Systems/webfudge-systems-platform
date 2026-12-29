'use client'

import { useMemo, useState } from 'react'
import { Button, Card, EmptyState, HatchedBarChart, Input, KPICard, PinnedLineChart, SegmentedControl, SelectField, UpgradePrompt, planErrorDetails, usePlanFeature, ChartSkeleton } from '@webfudge/ui'
import { Download } from 'lucide-react'
import { AccessNote, DataTable, KpiRow, NameCell, Notice, Page, TestModeNotice } from './shared'
import { adsApi } from '../lib/api'
import { useLoad } from '../lib/useLoad'
import { useAdsRole } from '../lib/useAdsRole'
import { BREAKDOWNS } from '../lib/constants'
import { REPORT_COLUMNS, downloadCsv, toCsv } from '../lib/csv'
import { RANGES, compact, delta, money, pct, rangeFor, shortDate, thinLabels, times } from '../lib/format'

export default function ReportsApp() {
  const { can } = useAdsRole()
  const breakdownsOn = usePlanFeature('ads.breakdowns').allowed
  const [preset, setPreset] = useState('30')
  const [custom, setCustom] = useState(() => rangeFor('30'))
  const [breakdown, setBreakdown] = useState('none')
  const [accountId, setAccountId] = useState('')
  const [metric, setMetric] = useState('spend')
  const range = preset === 'custom' ? custom : rangeFor(preset)
  const accounts = useLoad(() => adsApi.accounts.list().then((r) => r.data.filter((a) => a.status !== 'disconnected')), [])
  const rep = useLoad(() => adsApi.reports({ ...range, breakdown, accountId }).then((r) => r.data), [range.from, range.to, breakdown, accountId])
  const d = rep.data
  const upgrade = useMemo(() => (rep.error && breakdown !== 'none' ? planErrorDetails(rep.errorObj) : null), [rep.error, breakdown, rep.errorObj])

  if (!can('reports')) return <AccessNote title="Reports">Your role cannot see reports.</AccessNote>

  const t = d?.totals
  const p = d?.previous
  const rows = (breakdown === 'none' ? d?.campaigns : d?.breakdownRows) || []
  const chart = (d?.series || []).map((s) => ({ label: shortDate(s.date), value: s[metric] || 0 }))
  const fmt = (v) => (metric === 'spend' ? money(v, 'INR', { short: true }) : metric === 'roas' ? times(v) : compact(v))
  const kpi = (title, key, format, inverse) => (
    <KPICard title={title} value={t ? format(t[key]) : '–'} change={t && p ? delta(t[key], p[key], { inverse })?.text : undefined} changeType={delta(t?.[key], p?.[key], { inverse })?.type} changeLabel="vs previous period" />
  )
  const columns = [
    { key: 'name', title: breakdown === 'none' ? 'Campaign' : BREAKDOWNS.find((b) => b.value === breakdown)?.label, render: (v) => <NameCell title={v} /> },
    { key: 'spend', title: 'Spend', render: (v) => money(v) },
    { key: 'impressions', title: 'Impressions', render: (v) => compact(v) },
    { key: 'clicks', title: 'Clicks', render: (v) => compact(v) },
    { key: 'ctr', title: 'CTR', render: (v) => pct(v) },
    { key: 'results', title: 'Results', render: (v) => compact(v) },
    { key: 'costPerResult', title: 'Cost per result', render: (v) => (v ? money(v) : '–') },
    { key: 'roas', title: 'ROAS', render: (v) => (v ? times(v) : '–') },
  ]
  const setField = (k) => (e) => setCustom({ ...custom, [k]: e.target.value })

  return (
    <Page
      breadcrumb={[{ label: 'Reports' }]}
      title="Reports"
      subtitle="Spend and results for the dates you pick."
      actions={<Button variant="secondary" rounded="pill" disabled={!rows.length} onClick={() => downloadCsv(`fudge-ads-${range.from}-to-${range.to}.csv`, toCsv(REPORT_COLUMNS, rows))}><Download className="mr-2 h-4 w-4" />Export CSV</Button>}
    >
      <TestModeNotice />
      <div className="flex flex-wrap items-end gap-3">
        <SelectField className="w-44" aria-label="Date range" value={preset} onChange={(e) => setPreset(e.target.value)}>
          {RANGES.map((r) => <option key={r.value} value={r.value}>{r.label}</option>)}
        </SelectField>
        {preset === 'custom' && (<>
          <Input containerClassName="w-44" aria-label="From" type="date" value={custom.from} max={custom.to} onChange={setField('from')} />
          <Input containerClassName="w-44" aria-label="To" type="date" value={custom.to} min={custom.from} onChange={setField('to')} />
        </>)}
        {(accounts.data || []).length > 1 && (
          <SelectField className="w-52" aria-label="Ad account" value={accountId} onChange={(e) => setAccountId(e.target.value)}>
            <option value="">All ad accounts</option>
            {accounts.data.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
          </SelectField>
        )}
        <SelectField className="w-48" aria-label="Break down by" value={breakdown} onChange={(e) => setBreakdown(e.target.value)}>
          {BREAKDOWNS.map((b) => <option key={b.value} value={b.value}>{b.label}{b.value !== 'none' && !breakdownsOn ? ' (Business)' : ''}</option>)}
        </SelectField>
      </div>
      {upgrade ? <UpgradePrompt {...upgrade} compact /> : <Notice tone="error">{rep.error}</Notice>}
      <KpiRow>
        {kpi('Spend', 'spend', (v) => money(v, 'INR', { short: true }), false)}
        {kpi('Results', 'results', compact, false)}
        {kpi('Cost per result', 'costPerResult', (v) => (v ? money(v) : '–'), true)}
        {kpi('ROAS', 'roas', (v) => (v ? times(v) : '–'), false)}
      </KpiRow>
      <Card title="Trend" subtitle={`${shortDate(range.from)} to ${shortDate(range.to)}`} actions={<SegmentedControl aria-label="Metric" value={metric} onChange={setMetric} options={[{ value: 'spend', label: 'Spend' }, { value: 'results', label: 'Results' }, { value: 'clicks', label: 'Clicks' }]} />}>
        {chart.some((c) => c.value) ? (
          chart.length > 31 ? <PinnedLineChart data={thinLabels(chart, 'label')} formatValue={fmt} /> : <HatchedBarChart data={thinLabels(chart.map((c) => ({ name: c.label, value: c.value })), 'name')} formatValue={fmt} />
        ) : rep.loading ? <ChartSkeleton label="Loading report" /> : <EmptyState title="No data for these dates" description="Pick a wider range or connect an ad account." />}
      </Card>
      <DataTable columns={columns} rows={rows.map((r) => ({ ...r, id: r.key }))} loading={rep.loading && !d} empty={<EmptyState title="Nothing to show" description="No spend in this range." />} />
    </Page>
  )
}
