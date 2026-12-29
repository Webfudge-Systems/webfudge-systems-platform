'use client'

import { useCallback, useEffect, useState } from 'react'
import { Button, Card, EmptyState, KPICard, TabsWithActions, PageSkeleton } from '@webfudge/ui'
import { DataTable, Notice, Page, AccessNote, StatusBadge } from '../shared'
import { useRouter } from 'next/navigation'
import { broadcastsApi } from '../../lib/api'
import { connectCan } from '../../lib/roles'
import { useConnectRole } from '../../lib/useConnectRole'
import { funnel, SKIP_LABEL, pct } from '../../lib/broadcasts'
import { BROADCAST_STATUS } from './BroadcastsApp'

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
  if (role && !connectCan(role, 'campaigns')) return <AccessNote title="Broadcast">Broadcasts need manager access.</AccessNote>
  if (!b) return <Page title="Broadcast" showBack>{err ? <Notice tone="error">{err}</Notice> : <PageSkeleton label="Loading broadcast" />}</Page>
  const s = b.stats
  const rows = funnel(s)
  const action = (label, fn, variant = 'secondary') => <Button variant={variant} rounded="pill" disabled={busy} onClick={act(fn)}>{label}</Button>
  const columns = [
    { key: 'name', title: 'Contact', render: (v) => <span className="font-semibold text-ink">{v || '–'}</span> },
    { key: 'phone', title: 'Phone' },
    { key: 'status', title: 'Status', render: (v) => <span className="capitalize">{v}</span> },
    { key: 'error', title: 'Detail', render: (v, r) => <span className="text-ink-2">{v || (r.skipReason ? SKIP_LABEL[r.skipReason] || r.skipReason : '')}</span> },
  ]
  return (
    <Page
      title={b.name}
      showBack
      breadcrumb={[{ label: 'Broadcasts', href: '/campaigns' }, { label: b.name }]}
      subtitle={`${b.channel?.name || ''} · ${b.message?.template?.name || b.message?.template?.id} · ${b.throttlePerMinute}/min${b.scheduledAt ? ` · scheduled ${new Date(b.scheduledAt).toLocaleString()}` : ''}`}
      actions={(
        <>
          <StatusBadge map={BROADCAST_STATUS} status={b.status} />
          {['draft', 'scheduled'].includes(b.status) && action('Send now', () => broadcastsApi.send(id), 'primary')}
          {b.status === 'sending' && action('Pause', () => broadcastsApi.action(id, 'pause'))}
          {b.status === 'paused' && action('Resume', () => broadcastsApi.action(id, 'resume'), 'primary')}
          {['draft', 'scheduled', 'sending', 'paused'].includes(b.status) && action('Cancel', () => broadcastsApi.action(id, 'cancel'))}
          {['draft', 'completed', 'cancelled'].includes(b.status) && action('Delete', async () => { await broadcastsApi.remove(id); router.push('/campaigns') })}
        </>
      )}
    >
      <Notice tone="error">{err}</Notice>
      <div className="grid gap-4 sm:grid-cols-3 lg:grid-cols-5" data-testid="funnel">
        {rows.map((r) => (
          <KPICard key={r.key} title={r.label} value={r.value} subtitle={`${r.rate} of ${r.key === 'read' || r.key === 'replied' ? 'delivered' : r.key === 'delivered' ? 'sent' : 'attempted'}`} />
        ))}
      </div>
      <p className="text-sm text-ink-2" data-testid="funnel-note">
        {s.total} in the audience: {s.pending} waiting, {s.queued} being sent, {s.skipped} left out
        {Object.keys(s.skippedReasons).length ? ` (${Object.entries(s.skippedReasons).map(([k, n]) => `${n} ${(SKIP_LABEL[k] || k).toLowerCase()}`).join(', ')})` : ''}.
        {' '}Link clicks are not tracked yet.
      </p>
      {Object.keys(s.errors).length > 0 && (
        <Card title="Failures">
          <ul className="space-y-1 text-sm">{Object.entries(s.errors).map(([k, n]) => <li key={k}>{n} × {k} <span className="text-ink-2">({pct(n, s.failed)})</span></li>)}</ul>
        </Card>
      )}
      <TabsWithActions variant="pill" tabs={TABS.map(([k, l]) => ({ key: k || 'all', label: l }))} activeTab={tab || 'all'} onTabChange={(k) => setTab(k === 'all' ? '' : k)} />
      <DataTable columns={columns} rows={recips?.data} loading={!recips} count={recips?.meta?.total} empty={<EmptyState title="Nothing here" />} />
      {recips?.meta && recips.meta.total > recips.data.length && <p className="text-xs text-ink-2">Showing the first {recips.data.length} of {recips.meta.total}.</p>}
    </Page>
  )
}
