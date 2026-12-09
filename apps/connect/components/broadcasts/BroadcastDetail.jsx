'use client'

import { useCallback, useEffect, useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { broadcastsApi } from '../../lib/api'
import { connectCan } from '../../lib/roles'
import { useConnectRole } from '../../lib/useConnectRole'
import { funnel, SKIP_LABEL, pct } from '../../lib/broadcasts'
import { StatusPill, card } from './BroadcastsApp'

const btn = 'rounded-lg border border-gray-300 px-3 py-1.5 text-sm font-medium hover:bg-gray-100 disabled:opacity-50 dark:border-neutral-700 dark:hover:bg-neutral-800'
const TABS = [['', 'All'], ['sent', 'Sent'], ['delivered', 'Delivered'], ['read', 'Read'], ['failed', 'Failed'], ['skipped', 'Skipped'], ['pending', 'Pending']]

export default function BroadcastDetail({ id }) {
  const router = useRouter()
  const { role } = useConnectRole()
  const [b, setB] = useState(null)
  const [recips, setRecips] = useState(null)
  const [tab, setTab] = useState('')
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)
  const load = useCallback(async () => {
    try {
      setB((await broadcastsApi.get(id)).data)
      setRecips(await broadcastsApi.recipients(id, { status: tab || undefined, pageSize: 100 }))
    } catch (x) { setErr(x?.message || 'Could not load this broadcast.') }
  }, [id, tab])
  useEffect(() => { load() }, [load])
  // Live numbers while it is running (status callbacks keep arriving after the last message is sent).
  useEffect(() => {
    if (!b || !['sending', 'completed', 'paused'].includes(b.status)) return undefined
    const t = setInterval(load, 8000)
    return () => clearInterval(t)
  }, [b, load])

  const act = (fn) => async () => { setBusy(true); setErr(''); try { await fn(); await load() } catch (x) { setErr(x?.message || 'Action failed.') } finally { setBusy(false) } }
  if (role && !connectCan(role, 'campaigns')) return <p className="p-6 text-sm">Broadcasts need manager access.</p>
  if (!b) return <p className="p-6 text-sm">{err || 'Loading…'}</p>
  const s = b.stats
  const rows = funnel(s)
  return (
    <div className="mx-auto max-w-5xl space-y-4 p-6">
      <Link href="/campaigns" className="text-sm text-emerald-700 hover:underline dark:text-emerald-400">← Broadcasts</Link>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="flex items-center gap-2 text-xl font-semibold">{b.name} <StatusPill status={b.status} /></h1>
          <p className="text-sm text-gray-500 dark:text-neutral-400">{b.channel?.name} · {b.message?.template?.name || b.message?.template?.id} · {b.throttlePerMinute}/min{b.scheduledAt ? ` · scheduled ${new Date(b.scheduledAt).toLocaleString()}` : ''}</p>
        </div>
        <div className="flex gap-2">
          {['draft', 'scheduled'].includes(b.status) && <button className={btn} disabled={busy} onClick={act(() => broadcastsApi.send(id))}>Send now</button>}
          {b.status === 'sending' && <button className={btn} disabled={busy} onClick={act(() => broadcastsApi.action(id, 'pause'))}>Pause</button>}
          {b.status === 'paused' && <button className={btn} disabled={busy} onClick={act(() => broadcastsApi.action(id, 'resume'))}>Resume</button>}
          {['draft', 'scheduled', 'sending', 'paused'].includes(b.status) && <button className={btn} disabled={busy} onClick={act(() => broadcastsApi.action(id, 'cancel'))}>Cancel</button>}
          {['draft', 'completed', 'cancelled'].includes(b.status) && <button className={btn} disabled={busy} onClick={act(async () => { await broadcastsApi.remove(id); router.push('/campaigns') })}>Delete</button>}
        </div>
      </div>
      {err && <p role="alert" className="text-sm text-red-600">{err}</p>}

      <div className="grid gap-3 sm:grid-cols-3 lg:grid-cols-5" data-testid="funnel">
        {rows.map((r) => (
          <div key={r.key} className={card}>
            <p className="text-xs text-gray-500 dark:text-neutral-400">{r.label}</p>
            <p className="mt-1 text-2xl font-semibold">{r.value}</p>
            <p className="text-xs text-gray-500 dark:text-neutral-400">{r.rate} of {r.key === 'read' || r.key === 'replied' ? 'delivered' : r.key === 'delivered' ? 'sent' : 'attempted'}</p>
          </div>
        ))}
      </div>
      <p className="text-sm text-gray-600 dark:text-neutral-300" data-testid="funnel-note">
        {s.total} in the audience: {s.pending} waiting, {s.queued} being sent, {s.skipped} left out
        {Object.keys(s.skippedReasons).length ? ` (${Object.entries(s.skippedReasons).map(([k, n]) => `${n} ${(SKIP_LABEL[k] || k).toLowerCase()}`).join(', ')})` : ''}.
        {' '}Link clicks are not tracked yet.
      </p>
      {Object.keys(s.errors).length > 0 && (
        <div className={card}>
          <h2 className="mb-2 text-sm font-semibold">Failures</h2>
          <ul className="space-y-1 text-sm">{Object.entries(s.errors).map(([k, n]) => <li key={k}>{n} × {k} <span className="text-gray-500">({pct(n, s.failed)})</span></li>)}</ul>
        </div>
      )}

      <div className={`${card} p-0`}>
        <div className="flex flex-wrap gap-1 border-b border-gray-200 p-3 dark:border-neutral-800" role="tablist">
          {TABS.map(([k, l]) => <button key={k} role="tab" aria-selected={tab === k} onClick={() => setTab(k)} className={`rounded-lg px-3 py-1 text-sm ${tab === k ? 'bg-emerald-50 font-medium text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300' : 'text-gray-600 dark:text-neutral-300'}`}>{l}</button>)}
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="text-xs uppercase text-gray-500"><tr><th className="px-4 py-2">Contact</th><th>Phone</th><th>Status</th><th>Detail</th></tr></thead>
            <tbody>
              {recips?.data?.length === 0 && <tr><td className="px-4 py-6 text-gray-500" colSpan={4}>Nothing here.</td></tr>}
              {recips?.data?.map((r) => (
                <tr key={r.id} className="border-t border-gray-100 dark:border-neutral-800">
                  <td className="px-4 py-2">{r.name || '–'}</td><td>{r.phone}</td><td className="capitalize">{r.status}</td>
                  <td className="text-gray-500">{r.error || (r.skipReason ? SKIP_LABEL[r.skipReason] || r.skipReason : '')}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {recips?.meta && recips.meta.total > recips.data.length && <p className="p-3 text-xs text-gray-500">Showing the first {recips.data.length} of {recips.meta.total}.</p>}
      </div>
    </div>
  )
}
