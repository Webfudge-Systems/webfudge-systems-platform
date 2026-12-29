'use client'

import { SelectField, Button, ListSkeleton } from '@webfudge/ui'
import { useCallback, useEffect, useState } from 'react'
import { Plug } from 'lucide-react'
import { request } from '../../../lib/api'
import { connectCan } from '../../../lib/roles'
import { useConnectRole } from '../../../lib/useConnectRole'
import { ChannelBadge } from '../../../components/inbox/ChannelBadge'
import { META_TYPES } from '../../../lib/channels'

const card = 'rounded-card bg-white p-5 shadow-card'
const STATE_KEY = 'connect-meta-state'
const call = async (method, path, body) => (await request(method, path, body)).data

export default function ChannelsPage() {
  const { role } = useConnectRole()
  const [channels, setChannels] = useState(null)
  const [status, setStatus] = useState(null)
  const [pending, setPending] = useState(null) // { selection, pages }
  const [pageId, setPageId] = useState('')
  const [platforms, setPlatforms] = useState({ messenger: true, instagram: true })
  const [msg, setMsg] = useState(null)
  const [busy, setBusy] = useState(false)

  const flash = (text, error = false) => setMsg({ text, error })
  const run = async (fn) => {
    setBusy(true)
    setMsg(null)
    try { await fn() } catch (e) { flash(e.message, true) } finally { setBusy(false) }
  }
  const load = useCallback(async () => {
    const [list, st] = await Promise.all([request('GET', '/channels'), call('GET', '/connect-meta/status')])
    setChannels(list.data.filter((c) => META_TYPES.includes(c.type)))
    setStatus(st)
  }, [])
  const complete = useCallback(async (code, state) => {
    const r = await call('POST', '/connect-meta/oauth/complete', { code, state, redirectUri: `${window.location.origin}/settings/channels` })
    setPending(r)
    setPageId(r.pages[0]?.id || '')
  }, [])

  useEffect(() => {
    if (!role || !connectCan(role, 'settings')) return
    run(async () => {
      await load()
      const p = new URLSearchParams(window.location.search) // returning from Meta's login dialog
      const code = p.get('code')
      if (code && p.get('state') === sessionStorage.getItem(STATE_KEY)) {
        window.history.replaceState({}, '', '/settings/channels')
        await complete(code, p.get('state'))
      }
    })
  }, [role, load, complete])

  if (!role) return null
  if (!connectCan(role, 'settings')) return <p className="text-sm text-ink-2">Only organization Admins and Owners can connect channels.</p>

  const start = () => run(async () => {
    const r = await call('POST', '/connect-meta/oauth/start', { redirectUri: `${window.location.origin}/settings/channels` })
    sessionStorage.setItem(STATE_KEY, r.state)
    if (r.mode === 'mock') return complete('mock-demo', r.state) // no Meta app configured yet: simulate the login
    window.location.href = r.url
  })
  const connect = () => run(async () => {
    const chosen = Object.keys(platforms).filter((k) => platforms[k])
    await call('POST', '/connect-meta/channels', { selection: pending.selection, pageId, platforms: chosen })
    setPending(null)
    await load()
    flash('Connected. New Instagram and Messenger conversations will appear in the inbox.')
  })
  const disconnect = (c) => {
    if (!window.confirm(`Disconnect ${c.name}? Existing conversations are kept, but you will stop receiving messages.`)) return
    run(async () => { await call('DELETE', `/channels/${c.id}`); await load(); flash('Disconnected') })
  }
  const page = pending?.pages.find((p) => p.id === pageId)

  return (
    <div className="space-y-5">
      <p className="text-sm text-ink-2">Connect Instagram and Messenger so their DMs arrive in the shared inbox.</p>
      {msg && <p role="status" className={`rounded-ctl px-3 py-2 text-sm ${msg.error ? 'bg-rose-soft text-rose-ink' : 'bg-sage text-sage-ink'}`}>{msg.text}</p>}
      {status?.mode === 'mock' && <p className="rounded-ctl bg-sand-soft px-3 py-2 text-sm text-sand-ink">Meta is running in test mode: no Meta app is configured on this server, so connecting uses sample pages and nothing is sent to Meta.</p>}

      <section className={card}>
        <h2 className="font-medium">Instagram + Facebook Messenger</h2>
        <p className="mt-1 text-sm text-ink-2">Log in with Meta and choose a Facebook Page. Its linked Instagram professional account can be connected too. Replies are allowed within Meta's 24-hour window after the contact's last message (7 days for a person replying).</p>
        {!pending ? (
          <Button onClick={start} disabled={busy} rounded="pill" className="mt-4">Connect with Meta</Button>
        ) : (
          <div className="mt-4 space-y-3">
            <label className="block text-sm font-medium" htmlFor="page">Facebook Page</label>
            <SelectField id="page" value={pageId} onChange={(e) => setPageId(e.target.value)}>
              {pending.pages.map((p) => <option key={p.id} value={p.id}>{p.name}{p.instagram ? ` (+ @${p.instagram.username || p.instagram.id})` : ''}</option>)}
            </SelectField>
            <label className="flex items-center gap-2 text-sm"><input className="h-4 w-4 shrink-0 accent-accent" type="checkbox" checked={platforms.messenger} onChange={(e) => setPlatforms({ ...platforms, messenger: e.target.checked })} />Facebook Messenger</label>
            <label className="flex items-center gap-2 text-sm"><input className="h-4 w-4 shrink-0 accent-accent" type="checkbox" disabled={!page?.instagram} checked={platforms.instagram && !!page?.instagram} onChange={(e) => setPlatforms({ ...platforms, instagram: e.target.checked })} />Instagram DMs{page && !page.instagram ? ' (this Page has no linked Instagram account)' : ''}</label>
            <div className="flex gap-2">
              <Button onClick={connect} disabled={busy || !pageId || !(platforms.messenger || (platforms.instagram && page?.instagram))} rounded="pill">Connect</Button>
              <Button onClick={() => setPending(null)} disabled={busy} variant="secondary" rounded="pill">Cancel</Button>
            </div>
          </div>
        )}
      </section>

      <section className={card}>
        <h2 className="font-medium">Connected</h2>
        {!channels ? <ListSkeleton rows={3} label="Loading channels" className="mt-2" /> : channels.length === 0 ? <p className="mt-2 text-sm text-ink-2">Nothing connected yet.</p> : (
          <ul className="mt-2 divide-y divide-line text-sm">
            {channels.map((c) => (
              <li key={c.id} className="flex items-center justify-between gap-3 py-2">
                <span className="flex min-w-0 items-center gap-2"><ChannelBadge type={c.type} /><span className="truncate">{c.name}</span>{c.status !== 'active' && <span className="text-xs text-rose-ink">{c.status}</span>}</span>
                <Button onClick={() => disconnect(c)} disabled={busy} variant="ghost" rounded="pill" size="sm" className="!text-rose-ink">Disconnect</Button>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  )
}
