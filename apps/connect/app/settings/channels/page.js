'use client'

import { useCallback, useEffect, useState } from 'react'
import { Plug } from 'lucide-react'
import { request } from '../../../lib/api'
import { connectCan } from '../../../lib/roles'
import { useConnectRole } from '../../../lib/useConnectRole'
import { ChannelBadge } from '../../../components/inbox/ChannelBadge'
import { META_TYPES } from '../../../lib/channels'

const card = 'rounded-xl border border-gray-200 bg-white p-5 dark:border-neutral-800 dark:bg-neutral-900'
const btn = 'rounded-lg px-3 py-2 text-sm font-medium disabled:opacity-50'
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
  if (!connectCan(role, 'settings')) return <p className="p-8 text-sm text-gray-600 dark:text-neutral-400">Only organization Admins and Owners can connect channels.</p>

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
    <div className="mx-auto max-w-3xl space-y-6 px-6 py-8">
      <header className="flex items-center gap-3">
        <Plug className="h-6 w-6 text-emerald-600" aria-hidden="true" />
        <div>
          <h1 className="text-xl font-semibold tracking-tight">Channels</h1>
          <p className="text-sm text-gray-600 dark:text-neutral-400">Connect Instagram and Messenger so their DMs arrive in the shared inbox.</p>
        </div>
      </header>
      {msg && <p role="status" className={`rounded-lg px-3 py-2 text-sm ${msg.error ? 'bg-red-50 text-red-700 dark:bg-red-950 dark:text-red-300' : 'bg-emerald-50 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300'}`}>{msg.text}</p>}
      {status?.mode === 'mock' && <p className="rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-800 dark:bg-amber-950 dark:text-amber-300">Meta is running in test mode: no Meta app is configured on this server, so connecting uses sample pages and nothing is sent to Meta.</p>}

      <section className={card}>
        <h2 className="font-medium">Instagram + Facebook Messenger</h2>
        <p className="mt-1 text-sm text-gray-600 dark:text-neutral-400">Log in with Meta and choose a Facebook Page. Its linked Instagram professional account can be connected too. Replies are allowed within Meta's 24-hour window after the contact's last message (7 days for a person replying).</p>
        {!pending ? (
          <button onClick={start} disabled={busy} className={`${btn} mt-4 bg-emerald-600 text-white hover:bg-emerald-700`}>Connect with Meta</button>
        ) : (
          <div className="mt-4 space-y-3">
            <label className="block text-sm font-medium" htmlFor="page">Facebook Page</label>
            <select id="page" value={pageId} onChange={(e) => setPageId(e.target.value)} className="w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm dark:border-neutral-700 dark:bg-neutral-950">
              {pending.pages.map((p) => <option key={p.id} value={p.id}>{p.name}{p.instagram ? ` (+ @${p.instagram.username || p.instagram.id})` : ''}</option>)}
            </select>
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={platforms.messenger} onChange={(e) => setPlatforms({ ...platforms, messenger: e.target.checked })} />Facebook Messenger</label>
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" disabled={!page?.instagram} checked={platforms.instagram && !!page?.instagram} onChange={(e) => setPlatforms({ ...platforms, instagram: e.target.checked })} />Instagram DMs{page && !page.instagram ? ' (this Page has no linked Instagram account)' : ''}</label>
            <div className="flex gap-2">
              <button onClick={connect} disabled={busy || !pageId || !(platforms.messenger || (platforms.instagram && page?.instagram))} className={`${btn} bg-emerald-600 text-white hover:bg-emerald-700`}>Connect</button>
              <button onClick={() => setPending(null)} disabled={busy} className={`${btn} border border-gray-300 dark:border-neutral-700`}>Cancel</button>
            </div>
          </div>
        )}
      </section>

      <section className={card}>
        <h2 className="font-medium">Connected</h2>
        {!channels ? <p className="mt-2 text-sm text-gray-500">Loading…</p> : channels.length === 0 ? <p className="mt-2 text-sm text-gray-500">Nothing connected yet.</p> : (
          <ul className="mt-2 divide-y divide-gray-100 text-sm dark:divide-neutral-800">
            {channels.map((c) => (
              <li key={c.id} className="flex items-center justify-between gap-3 py-2">
                <span className="flex min-w-0 items-center gap-2"><ChannelBadge type={c.type} /><span className="truncate">{c.name}</span>{c.status !== 'active' && <span className="text-xs text-red-600">{c.status}</span>}</span>
                <button onClick={() => disconnect(c)} disabled={busy} className="text-sm text-red-700 underline disabled:opacity-50 dark:text-red-300">Disconnect</button>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  )
}
