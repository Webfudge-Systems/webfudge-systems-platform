'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import { analyticsApi, inboxApi } from '../../lib/api'
import CtwaReport from './CtwaReport'
import { connectCan } from '../../lib/roles'
import { useConnectRole } from '../../lib/useConnectRole'
import { PRESETS, browserTz, presetRange, buildQuery, formatDuration, formatPct, isEmptySummary } from '../../lib/analytics'

const card = 'rounded-xl border border-gray-200 bg-white p-4 dark:border-neutral-800 dark:bg-neutral-900'
const field = 'rounded-lg border border-gray-200 bg-white px-3 py-1.5 text-sm dark:border-neutral-800 dark:bg-neutral-950'
const STATUS_COLOR = { open: 'bg-orange-500', pending: 'bg-amber-400', resolved: 'bg-emerald-500' }

const Stat = ({ title, value, hint }) => (
  <div className={card}>
    <p className="text-xs text-gray-500 dark:text-neutral-400">{title}</p>
    <p className="mt-1 text-2xl font-semibold text-gray-900 dark:text-neutral-100">{value}</p>
    {hint && <p className="mt-1 text-xs text-gray-500 dark:text-neutral-400">{hint}</p>}
  </div>
)

function Placeholder({ title, after, fields }) {
  return (
    <div className={`${card} border-dashed`} data-testid={`placeholder-${title}`}>
      <div className="flex items-center justify-between">
        <h3 className="text-sm font-semibold text-gray-900 dark:text-neutral-100">{title}</h3>
        <span className="rounded-full bg-gray-100 px-2 py-0.5 text-[10px] font-medium text-gray-600 dark:bg-neutral-800 dark:text-neutral-300">Available after {after}</span>
      </div>
      <p className="mt-2 text-sm text-gray-500 dark:text-neutral-400">No data is shown until {after} ship. Nothing here is estimated.</p>
      <p className="mt-2 text-xs text-gray-400 dark:text-neutral-500">Reserved fields: {fields}</p>
    </div>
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
              <rect x={i * w + w * 0.12} y={40 - h} width={w * 0.76} height={h} rx="0.6" className="fill-orange-500/80" />
            </g>
          )
        })}
      </svg>
      <div className="mt-1 flex justify-between text-[11px] text-gray-500 dark:text-neutral-400">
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
          <div className="flex justify-between text-sm"><span className="capitalize text-gray-700 dark:text-neutral-300">{i.label}</span><span className="tabular-nums text-gray-500 dark:text-neutral-400">{i.value}</span></div>
          <div className="mt-1 h-2 rounded-full bg-gray-100 dark:bg-neutral-800"><div className={`h-2 rounded-full ${i.color || 'bg-orange-500'}`} style={{ width: `${(i.value / total) * 100}%` }} /></div>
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
    return <div className="p-8 text-sm text-gray-600 dark:text-neutral-400" role="alert">Analytics is available to managers, admins and owners.</div>
  }
  const pick = (key) => { setPreset(key); if (key !== 'custom') setRange(presetRange(key, tz)) }
  const { summary: s, loading, error, series, board, truncated } = state
  const empty = !loading && !error && isEmptySummary(s)

  return (
    <div className="mx-auto max-w-6xl space-y-5 p-4 sm:p-6">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold text-gray-900 dark:text-neutral-100">Analytics</h1>
          <p className="text-xs text-gray-500 dark:text-neutral-400">Team performance by date range and channel. Days follow your time zone ({tz}).</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex overflow-hidden rounded-lg border border-gray-200 dark:border-neutral-800" role="group" aria-label="Date range">
            {PRESETS.map((p) => (
              <button key={p.key} onClick={() => pick(p.key)} aria-pressed={preset === p.key} className={`px-3 py-1.5 text-sm ${preset === p.key ? 'bg-orange-500 text-white' : 'bg-white text-gray-700 hover:bg-gray-50 dark:bg-neutral-950 dark:text-neutral-300 dark:hover:bg-neutral-900'}`}>{p.label}</button>
            ))}
          </div>
          {preset === 'custom' && (
            <>
              <input type="date" aria-label="From" value={range.from} max={range.to} onChange={(e) => setRange((r) => ({ ...r, from: e.target.value }))} className={field} />
              <input type="date" aria-label="To" value={range.to} min={range.from} onChange={(e) => setRange((r) => ({ ...r, to: e.target.value }))} className={field} />
            </>
          )}
          <select aria-label="Channel" value={channelId} onChange={(e) => setChannelId(e.target.value)} className={field}>
            <option value="">All channels</option>
            {channels.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
          <select aria-label="Agent" value={agentId} onChange={(e) => setAgentId(e.target.value)} className={field}>
            <option value="">All agents</option>
            {agents.map((a) => <option key={a.id} value={a.id}>{[a.firstName, a.lastName].filter(Boolean).join(' ') || a.username}</option>)}
          </select>
        </div>
      </header>

      {!query && <p className="text-sm text-amber-600" role="alert">Pick a valid date range: the start must be on or before the end.</p>}
      {error && <div className={`${card} flex items-center justify-between text-sm text-red-600`} role="alert"><span>{error}</span><button onClick={load} className="rounded-lg border border-red-200 px-3 py-1 hover:bg-red-50 dark:border-red-900 dark:hover:bg-red-950">Retry</button></div>}
      {truncated && <p className="text-xs text-amber-600" role="status">This range has more than 5,000 conversations. Figures cover the most recent 5,000; narrow the range for exact numbers.</p>}

      {loading && !s && <div className="grid grid-cols-2 gap-3 lg:grid-cols-4" aria-busy="true">{[0, 1, 2, 3].map((i) => <div key={i} className="h-24 animate-pulse rounded-xl bg-gray-100 dark:bg-neutral-800" />)}</div>}

      {empty && (
        <div className={`${card} py-12 text-center`} data-testid="empty-state">
          <p className="font-medium text-gray-900 dark:text-neutral-100">No conversations in this range yet</p>
          <p className="mt-1 text-sm text-gray-500 dark:text-neutral-400">Metrics appear as customers message you. Try a wider date range or clear the filters.</p>
        </div>
      )}

      {s && !empty && (
        <div className={loading ? 'opacity-60 transition-opacity' : ''}>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <Stat title="Conversations" value={s.total} hint={`${s.byStatus.resolved} resolved`} />
            <Stat title="First response (median)" value={formatDuration(s.firstResponse.medianSeconds)} hint={`p90 ${formatDuration(s.firstResponse.p90Seconds)} · ${s.firstResponse.awaiting} awaiting reply`} />
            <Stat title="Resolution (median)" value={formatDuration(s.resolution.medianSeconds)} hint={`p90 ${formatDuration(s.resolution.p90Seconds)} · ${s.resolution.count} resolved`} />
            <Stat title="SLA breaches" value={s.sla.breached} hint={s.sla.tracked ? `${formatPct(s.sla.rate)} of ${s.sla.tracked} tracked` : 'No SLA targets set'} />
          </div>

          <div className="mt-4 grid gap-4 lg:grid-cols-3">
            <section className={`${card} lg:col-span-2`}><h2 className="mb-3 text-sm font-semibold text-gray-900 dark:text-neutral-100">Conversation volume</h2><VolumeChart days={series} /></section>
            <section className={card}>
              <h2 className="mb-3 text-sm font-semibold text-gray-900 dark:text-neutral-100">Status</h2>
              <Bars items={['open', 'pending', 'resolved'].map((k) => ({ label: k, value: s.byStatus[k], color: STATUS_COLOR[k] }))} />
              <h2 className="mb-3 mt-5 text-sm font-semibold text-gray-900 dark:text-neutral-100">By channel</h2>
              <Bars items={s.byChannel.map((c) => ({ label: c.name || c.type, value: c.count }))} />
            </section>
          </div>

          <section className={`${card} mt-4 overflow-x-auto`}>
            <h2 className="mb-3 text-sm font-semibold text-gray-900 dark:text-neutral-100">Agent leaderboard</h2>
            {board.length === 0 ? <p className="text-sm text-gray-500 dark:text-neutral-400">No conversations are assigned to agents in this range.</p> : (
              <table className="w-full min-w-[480px] text-sm">
                <thead><tr className="text-left text-xs text-gray-500 dark:text-neutral-400"><th className="pb-2 font-medium">Agent</th><th className="pb-2 text-right font-medium">Handled</th><th className="pb-2 text-right font-medium">Median first response</th><th className="pb-2 text-right font-medium">Resolved</th><th className="pb-2 text-right font-medium">SLA breaches</th></tr></thead>
                <tbody>{board.map((r) => (
                  <tr key={r.userId} className="border-t border-gray-100 dark:border-neutral-800">
                    <td className="py-2 text-gray-900 dark:text-neutral-100">{r.name}</td><td className="py-2 text-right tabular-nums">{r.handled}</td>
                    <td className="py-2 text-right tabular-nums">{formatDuration(r.medianFirstResponseSeconds)}</td><td className="py-2 text-right tabular-nums">{r.resolved}</td><td className="py-2 text-right tabular-nums">{r.slaBreaches}</td>
                  </tr>))}</tbody>
              </table>
            )}
          </section>

          <CtwaReport range={range} />

          <div className="mt-4 grid gap-4 md:grid-cols-2">
            <Placeholder title="Bot vs human resolution" after="chatbots" fields="resolvedBy: human | bot | unknown" />
            <Placeholder title="Campaign ROI" after="campaigns" fields="dealsWon, revenue per campaign reply" />
          </div>
        </div>
      )}
    </div>
  )
}
