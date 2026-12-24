'use client'

import { Button, Card, EmptyState, Input, KPICard, SegmentedControl, SelectField, Table } from '@webfudge/ui'
import { AccessNote, KpiRow, Notice, Page } from '../shared'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { analyticsApi, inboxApi } from '../../lib/api'
import CtwaReport from './CtwaReport'
import { connectCan } from '../../lib/roles'
import { useConnectRole } from '../../lib/useConnectRole'
import { PRESETS, browserTz, presetRange, buildQuery, formatDuration, formatPct, isEmptySummary } from '../../lib/analytics'

const STATUS_COLOR = { open: 'bg-accent', pending: 'bg-sand-ink/50', resolved: 'bg-sage-ink' }

function Placeholder({ title, after, fields }) {
  return (
    <Card title={title} subtitle={`Available after ${after}`} data-testid={`placeholder-${title}`}>
      <p className="text-sm text-ink-2">No data is shown until {after} ship. Nothing here is estimated.</p>
      <p className="mt-2 text-xs text-ink-3">Reserved fields: {fields}</p>
    </Card>
  )
}

function VolumeChart({ days }) {
  const max = Math.max(1, ...days.map((d) => d.count))
  const w = 100 / Math.max(days.length, 1)
  return (
    <div>
      <svg viewBox="0 0 100 40" preserveAspectRatio="none" className="h-40 w-full" role="img" aria-label="Conversations per day">
        {days.map((d, i) => {
          const h = (d.count / max) * 38
          return (
            <g key={d.date}>
              <title>{`${d.date}: ${d.count} conversations, ${d.resolved} resolved`}</title>
              <rect x={i * w + w * 0.12} y={40 - h} width={w * 0.76} height={h} rx="0.6" className="fill-accent" />
            </g>
          )
        })}
      </svg>
      <div className="mt-1 flex justify-between text-[11px] text-ink-2">
        <span>{days[0]?.date}</span>
        <span>peak {max}/day</span>
        <span>{days[days.length - 1]?.date}</span>
      </div>
    </div>
  )
}

function Bars({ items }) {
  const total = items.reduce((a, b) => a + b.value, 0) || 1
  return (
    <ul className="space-y-2">
      {items.map((i) => (
        <li key={i.label}>
          <div className="flex justify-between text-sm"><span className="capitalize text-ink-2">{i.label}</span><span className="tabular-nums text-ink-2">{i.value}</span></div>
          <div className="mt-1 h-2 rounded-full bg-canvas"><div className={`h-2 rounded-full ${i.color || 'bg-accent'}`} style={{ width: `${(i.value / total) * 100}%` }} /></div>
        </li>
      ))}
    </ul>
  )
}

export default function AnalyticsApp() {
  const { role } = useConnectRole()
  const tz = useMemo(browserTz, [])
  const [preset, setPreset] = useState('30d')
  const [range, setRange] = useState(() => presetRange('30d', tz))
  const [channelId, setChannelId] = useState('')
  const [agentId, setAgentId] = useState('')
  const [channels, setChannels] = useState([])
  const [agents, setAgents] = useState([])
  const [state, setState] = useState({ loading: true, error: null, summary: null, series: [], board: [], truncated: false })
  const allowed = role && connectCan(role, 'analytics')

  useEffect(() => {
    if (!allowed) return
    inboxApi.channels().then((r) => setChannels(r.data || [])).catch(() => {})
    inboxApi.agents().then((r) => setAgents(r.data || [])).catch(() => {})
  }, [allowed])

  const query = useMemo(() => buildQuery({ ...range, channelId, agentId, tz }), [range, channelId, agentId, tz])

  const load = useCallback(async () => {
    if (!query) return
    setState((s) => ({ ...s, loading: true, error: null }))
    try {
      const [s, t, a] = await Promise.all([analyticsApi.summary(query), analyticsApi.timeseries(query), analyticsApi.agents(query)])
      setState({ loading: false, error: null, summary: s.data, series: t.data || [], board: a.data || [], truncated: Boolean(s.meta?.truncated) })
    } catch (e) {
      setState((s) => ({ ...s, loading: false, error: e.message || 'Could not load analytics' }))
    }
  }, [query])

  useEffect(() => { if (allowed) load() }, [allowed, load])

  if (role && !allowed) {
    return <AccessNote title="Analytics">Analytics is available to managers, admins and owners.</AccessNote>
  }
  const pick = (key) => { setPreset(key); if (key !== 'custom') setRange(presetRange(key, tz)) }
  const { summary: s, loading, error, series, board, truncated } = state
  const empty = !loading && !error && isEmptySummary(s)

  const boardColumns = [
    { key: 'name', title: 'Agent', render: (v) => <span className="font-semibold text-ink">{v}</span> },
    { key: 'handled', title: 'Handled' },
    { key: 'medianFirstResponseSeconds', title: 'Median first response', render: (v) => formatDuration(v) },
    { key: 'resolved', title: 'Resolved' },
    { key: 'slaBreaches', title: 'SLA breaches' },
  ]

  return (
    <Page title="Analytics" subtitle={`Team performance by date range and channel. Days follow your time zone (${tz}).`}>
      <div className="flex flex-wrap items-center gap-3">
        <SegmentedControl aria-label="Date range" options={PRESETS.map((p) => ({ value: p.key, label: p.label }))} value={preset} onChange={pick} />
        {preset === 'custom' && (
          <>
            <Input type="date" aria-label="From" value={range.from} max={range.to} onChange={(e) => setRange((r) => ({ ...r, from: e.target.value }))} containerClassName="w-40" />
            <Input type="date" aria-label="To" value={range.to} min={range.from} onChange={(e) => setRange((r) => ({ ...r, to: e.target.value }))} containerClassName="w-40" />
          </>
        )}
        <div className="w-44"><SelectField aria-label="Channel" value={channelId} onChange={(e) => setChannelId(e.target.value)}>
          <option value="">All channels</option>
          {channels.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
        </SelectField></div>
        <div className="w-44"><SelectField aria-label="Agent" value={agentId} onChange={(e) => setAgentId(e.target.value)}>
          <option value="">All agents</option>
          {agents.map((a) => <option key={a.id} value={a.id}>{[a.firstName, a.lastName].filter(Boolean).join(' ') || a.username}</option>)}
        </SelectField></div>
      </div>

      {!query && <Notice tone="warning">Pick a valid date range: the start must be on or before the end.</Notice>}
      {error && <Notice tone="error"><span className="mr-3">{error}</span><Button variant="secondary" size="sm" rounded="pill" onClick={load}>Retry</Button></Notice>}
      {truncated && <Notice tone="warning">This range has more than 5,000 conversations. Figures cover the most recent 5,000; narrow the range for exact numbers.</Notice>}

      {loading && !s && <KpiRow>{[0, 1, 2, 3].map((i) => <div key={i} className="h-28 animate-pulse rounded-card bg-white" />)}</KpiRow>}

      {empty && (
        <Card data-testid="empty-state">
          <EmptyState title="No conversations in this range yet" description="Metrics appear as customers message you. Try a wider date range or clear the filters." />
        </Card>
      )}

      {s && !empty && (
        <div className={`space-y-4 ${loading ? 'opacity-60 transition-opacity' : ''}`}>
          <KpiRow>
            <KPICard title="Conversations" value={s.total} subtitle={`${s.byStatus.resolved} resolved`} />
            <KPICard title="First response (median)" value={formatDuration(s.firstResponse.medianSeconds)} subtitle={`p90 ${formatDuration(s.firstResponse.p90Seconds)} · ${s.firstResponse.awaiting} awaiting reply`} />
            <KPICard title="Resolution (median)" value={formatDuration(s.resolution.medianSeconds)} subtitle={`p90 ${formatDuration(s.resolution.p90Seconds)} · ${s.resolution.count} resolved`} />
            <KPICard title="SLA breaches" value={s.sla.breached} subtitle={s.sla.tracked ? `${formatPct(s.sla.rate)} of ${s.sla.tracked} tracked` : 'No SLA targets set'} />
          </KpiRow>

          <div className="grid gap-4 lg:grid-cols-3">
            <Card title="Conversation volume" className="lg:col-span-2"><VolumeChart days={series} /></Card>
            <Card title="Status and channel">
              <Bars items={['open', 'pending', 'resolved'].map((k) => ({ label: k, value: s.byStatus[k], color: STATUS_COLOR[k] }))} />
              <div className="my-4 border-t border-line" />
              <Bars items={s.byChannel.map((c) => ({ label: c.name || c.type, value: c.count }))} />
            </Card>
          </div>

          <Card title="Agent leaderboard">
            {board.length === 0 ? <p className="text-sm text-ink-2">No conversations are assigned to agents in this range.</p> : (
              <Table columns={boardColumns} data={board} keyField="userId" variant="modernEmbedded" />
            )}
          </Card>

          <CtwaReport range={range} />

          <div className="grid gap-4 md:grid-cols-2">
            <Placeholder title="Bot vs human resolution" after="chatbots" fields="resolvedBy: human | bot | unknown" />
            <Placeholder title="Campaign ROI" after="campaigns" fields="dealsWon, revenue per campaign reply" />
          </div>
        </div>
      )}
    </Page>
  )
}
