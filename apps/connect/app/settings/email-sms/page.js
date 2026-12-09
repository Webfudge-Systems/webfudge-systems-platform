'use client'

import { useCallback, useEffect, useState } from 'react'
import { Mail, MessageSquareText } from 'lucide-react'
import { request } from '../../../lib/api'
import { connectCan } from '../../../lib/roles'
import { useConnectRole } from '../../../lib/useConnectRole'
import { ChannelBadge } from '../../../components/inbox/ChannelBadge'

const card = 'rounded-xl border border-gray-200 bg-white p-5 dark:border-neutral-800 dark:bg-neutral-900'
const input = 'w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm dark:border-neutral-700 dark:bg-neutral-950'
const btn = 'rounded-lg px-3 py-2 text-sm font-medium disabled:opacity-50'
const primary = `${btn} bg-emerald-600 text-white hover:bg-emerald-700`
const ghost = `${btn} border border-gray-300 dark:border-neutral-700`
const call = async (method, path, body) => (await request(method, path, body)).data
const RESULT = {
  connected: ['Mailbox connected. New mail will appear in the inbox within a couple of minutes.', false],
  denied: ['The provider login was cancelled.', true],
  cancelled: ['The provider login was cancelled.', true],
  expired: ['The connect link expired. Start again.', true],
  not_member: ['Only organization Admins can connect a mailbox.', true],
  no_refresh: ['The provider did not give long-lived access. Remove the app from your account permissions and connect again.', true],
  conflict: ['This mailbox is already connected to another organization.', true],
  not_configured: ['Mailbox connection is not set up on this server yet.', true],
  exchange_failed: ['The provider refused the connection. Try again.', true],
}
const CATEGORY = { utility: 'Transactional / service', authentication: 'OTP / authentication', marketing: 'Promotional' }

export default function EmailSmsPage() {
  const { role } = useConnectRole()
  const [mail, setMail] = useState(null)
  const [mailStatus, setMailStatus] = useState(null)
  const [sms, setSms] = useState(null)
  const [smsStatus, setSmsStatus] = useState(null)
  const [templates, setTemplates] = useState({})
  const [secretUrl, setSecretUrl] = useState(null) // { label, url }: shown once
  const [msg, setMsg] = useState(null)
  const [busy, setBusy] = useState(false)
  const [fwd, setFwd] = useState({ address: '', name: '', fromName: '' })
  const [form, setForm] = useState({ name: '', userId: '', password: '', senderId: '', principalEntityId: '', country: 'IN', allowFreeForm: false })
  const [tpl, setTpl] = useState({ channel: null, id: '', name: '', body: '', category: 'utility' })

  const flash = (text, error = false) => setMsg({ text, error })
  const run = async (fn) => {
    setBusy(true)
    setMsg(null)
    try { await fn() } catch (e) { flash(e.message, true) } finally { setBusy(false) }
  }
  const load = useCallback(async () => {
    const [m, ms, s, ss] = await Promise.all([call('GET', '/connect-email/channels'), call('GET', '/connect-email/status'), call('GET', '/connect-sms/channels'), call('GET', '/connect-sms/status')])
    setMail(m); setMailStatus(ms); setSms(s); setSmsStatus(ss)
    const t = {}
    for (const c of s) t[c.id] = await call('GET', `/connect-sms/channels/${c.id}/templates`)
    setTemplates(t)
  }, [])

  useEffect(() => {
    if (!role || !connectCan(role, 'settings')) return
    run(load)
    const r = new URLSearchParams(window.location.search).get('email') // back from Google / Microsoft
    if (r && RESULT[r]) { flash(...RESULT[r]); window.history.replaceState({}, '', '/settings/email-sms') }
  }, [role, load])

  if (!role) return null
  if (!connectCan(role, 'settings')) return <p className="p-8 text-sm text-gray-600 dark:text-neutral-400">Only organization Admins and Owners can connect channels.</p>

  const oauth = (provider) => run(async () => { window.location.href = (await call('POST', '/connect-email/oauth/start', { provider })).url })
  const addForwarding = (e) => e.preventDefault() || run(async () => {
    const r = await call('POST', '/connect-email/forwarding', fwd)
    setSecretUrl({ label: `Forward ${r.channel.address} to this URL`, url: r.inboundUrl })
    setFwd({ address: '', name: '', fromName: '' })
    await load()
  })
  const rotate = (path, label) => run(async () => { setSecretUrl({ label, url: Object.values(await call('POST', path))[0] }) })
  const syncNow = (c) => run(async () => { const r = await call('POST', `/connect-email/channels/${c.id}/sync`); flash(`Synced: ${r.stored} new, ${r.duplicates} already had.`); await load() })
  const disconnect = (c) => {
    if (!window.confirm(`Disconnect ${c.name}? Existing conversations are kept, but you will stop receiving messages.`)) return
    run(async () => { await call('DELETE', `/channels/${c.id}`); await load(); flash('Disconnected') })
  }
  const connectSms = (e) => e.preventDefault() || run(async () => {
    const r = await call('POST', '/connect-sms/channels', form)
    setSecretUrl({ label: 'Set this as the inbound (MO) and delivery-report callback URL in your SMS provider panel', url: r.webhookUrl })
    setForm({ ...form, password: '', name: '' })
    await load()
  })
  const addTemplate = (e) => e.preventDefault() || run(async () => {
    await call('POST', `/connect-sms/channels/${tpl.channel}/templates`, { id: tpl.id, name: tpl.name, body: tpl.body, category: tpl.category })
    setTpl({ ...tpl, id: '', name: '', body: '' })
    await load()
    flash('Template saved')
  })
  const removeTemplate = (ch, t) => run(async () => { await call('DELETE', `/connect-sms/channels/${ch}/templates/${encodeURIComponent(t.id)}`); await load() })

  return (
    <div className="mx-auto max-w-3xl space-y-6 px-6 py-8">
      <header className="flex items-center gap-3">
        <Mail className="h-6 w-6 text-emerald-600" aria-hidden="true" />
        <div>
          <h1 className="text-xl font-semibold tracking-tight">Email and SMS</h1>
          <p className="text-sm text-gray-600 dark:text-neutral-400">Bring your support mailbox and SMS number into the shared inbox. Replies go out from here.</p>
        </div>
      </header>
      {msg && <p role="status" className={`rounded-lg px-3 py-2 text-sm ${msg.error ? 'bg-red-50 text-red-700 dark:bg-red-950 dark:text-red-300' : 'bg-emerald-50 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300'}`}>{msg.text}</p>}
      {secretUrl && (
        <div role="status" className="space-y-2 rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-100">
          <p className="font-medium">{secretUrl.label}</p>
          <code className="block break-all rounded bg-white p-2 text-xs dark:bg-neutral-900" data-testid="secret-url">{secretUrl.url}</code>
          <p className="text-xs">This URL contains a secret and is shown only now. Copy it before you leave this page.</p>
          <button onClick={() => setSecretUrl(null)} className={ghost}>I have copied it</button>
        </div>
      )}

      <section className={card}>
        <h2 className="flex items-center gap-2 font-medium"><Mail className="h-4 w-4" aria-hidden="true" />Email</h2>
        {mailStatus?.outbound && !mailStatus.outbound.configured && <p className="mt-2 rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-800 dark:bg-amber-950 dark:text-amber-300">Outbound e-mail for forwarding addresses is not set up on this server, so replies from those channels are not sent yet. Gmail and Outlook mailboxes send through their own account.</p>}
        <p className="mt-1 text-sm text-gray-600 dark:text-neutral-400">Connect a shared Gmail or Outlook mailbox (for example support@). Each email thread becomes a conversation; replies keep the thread.</p>
        <div className="mt-3 flex flex-wrap gap-2">
          {['google', 'microsoft'].map((p) => (
            <button key={p} onClick={() => oauth(p)} disabled={busy || !mailStatus?.providers?.[p]?.configured} title={mailStatus?.providers?.[p]?.configured ? undefined : `Not set up on this server (${(mailStatus?.providers?.[p]?.missing || []).join(', ')})`} className={primary}>
              Connect {p === 'google' ? 'Gmail' : 'Outlook'}
            </button>
          ))}
        </div>
        <h3 className="mt-5 text-sm font-medium">Or use a forwarding address</h3>
        <p className="mt-1 text-sm text-gray-600 dark:text-neutral-400">Forward mail from your support address (or point an inbound-parse service such as Resend or Postmark) to the URL you get here.</p>
        <form onSubmit={addForwarding} className="mt-3 grid gap-2 sm:grid-cols-3">
          <input aria-label="Support address" required type="email" placeholder="support@yourcompany.com" value={fwd.address} onChange={(e) => setFwd({ ...fwd, address: e.target.value })} className={input} />
          <input aria-label="Channel name" placeholder="Name (optional)" value={fwd.name} onChange={(e) => setFwd({ ...fwd, name: e.target.value })} className={input} />
          <input aria-label="Sender name" placeholder="Reply as (e.g. Acme Support)" value={fwd.fromName} onChange={(e) => setFwd({ ...fwd, fromName: e.target.value })} className={input} />
          <div className="sm:col-span-3"><button disabled={busy} className={primary}>Create forwarding address</button></div>
        </form>
        <ul className="mt-4 divide-y divide-gray-100 text-sm dark:divide-neutral-800">
          {!mail ? <li className="py-2 text-gray-500">Loading…</li> : mail.length === 0 ? <li className="py-2 text-gray-500">No email channel yet.</li> : mail.map((c) => (
            <li key={c.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
              <span className="flex min-w-0 items-center gap-2"><ChannelBadge type="email" /><span className="truncate">{c.address}</span>
                <span className="text-xs text-gray-500">{c.provider === 'forwarding' ? 'forwarding' : c.provider === 'google' ? 'Gmail' : 'Outlook'}</span>
                {c.status !== 'active' && <span className="text-xs text-red-600">{c.status === 'error' ? 'needs reconnecting' : c.status}</span>}
                {c.lastError && <span className="text-xs text-red-600">{c.lastError}</span>}
                {c.lastSyncAt && <span className="text-xs text-gray-400">synced {new Date(c.lastSyncAt).toLocaleTimeString()}</span>}</span>
              <span className="flex gap-3">
                {c.provider !== 'forwarding' && <button onClick={() => syncNow(c)} disabled={busy} className="text-emerald-700 underline disabled:opacity-50 dark:text-emerald-400">Sync now</button>}
                {c.provider === 'forwarding' && <button onClick={() => rotate(`/connect-email/channels/${c.id}/rotate-secret`, `New forwarding URL for ${c.address}`)} disabled={busy} className="underline disabled:opacity-50">New URL</button>}
                <button onClick={() => disconnect(c)} disabled={busy} className="text-red-700 underline disabled:opacity-50 dark:text-red-300">Disconnect</button>
              </span>
            </li>
          ))}
        </ul>
      </section>

      <section className={card}>
        <h2 className="flex items-center gap-2 font-medium"><MessageSquareText className="h-4 w-4" aria-hidden="true" />SMS (Gupshup, India DLT)</h2>
        {smsStatus?.mode === 'mock' && <p className="mt-2 rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-800 dark:bg-amber-950 dark:text-amber-300">SMS sending is in test mode on this server: nothing is sent to the operator yet.</p>}
        <p className="mt-1 text-sm text-gray-600 dark:text-neutral-400">In India every SMS must use a template registered on DLT, sent from your approved sender id. Add your registered templates below, then send them from the inbox.</p>
        <form onSubmit={connectSms} className="mt-3 grid gap-2 sm:grid-cols-2">
          <input aria-label="Gupshup SMS user id" required placeholder="Gupshup user id" value={form.userId} onChange={(e) => setForm({ ...form, userId: e.target.value })} className={input} />
          <input aria-label="Gupshup SMS password" required type="password" autoComplete="new-password" placeholder="Gupshup password" value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} className={input} />
          <input aria-label="DLT approved sender id" required placeholder="DLT sender id (header), e.g. ACMEIN" value={form.senderId} onChange={(e) => setForm({ ...form, senderId: e.target.value })} className={input} />
          <input aria-label="DLT principal entity id" placeholder="DLT principal entity (PE) id" value={form.principalEntityId} onChange={(e) => setForm({ ...form, principalEntityId: e.target.value })} className={input} />
          <input aria-label="Channel name" placeholder="Name (optional)" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} className={input} />
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={form.allowFreeForm} onChange={(e) => setForm({ ...form, allowFreeForm: e.target.checked })} />Allow free-form text (numbers outside India only)</label>
          <div className="sm:col-span-2"><button disabled={busy} className={primary}>Connect SMS number</button></div>
        </form>
        {!sms ? <p className="mt-3 text-sm text-gray-500">Loading…</p> : sms.length === 0 ? <p className="mt-3 text-sm text-gray-500">No SMS channel yet.</p> : sms.map((c) => (
          <div key={c.id} className="mt-4 border-t border-gray-100 pt-3 dark:border-neutral-800">
            <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
              <span className="flex items-center gap-2"><ChannelBadge type="sms" /><span>{c.name}</span><span className="text-xs text-gray-500">{c.senderId}</span>{c.status !== 'active' && <span className="text-xs text-red-600">{c.status}</span>}</span>
              <span className="flex gap-3">
                <button onClick={() => rotate(`/connect-sms/channels/${c.id}/rotate-secret`, `New callback URL for ${c.name}`)} disabled={busy} className="underline disabled:opacity-50">New callback URL</button>
                <button onClick={() => disconnect(c)} disabled={busy} className="text-red-700 underline disabled:opacity-50 dark:text-red-300">Disconnect</button>
              </span>
            </div>
            <ul className="mt-2 space-y-1 text-sm">
              {(templates[c.id] || []).map((t) => (
                <li key={t.id} className="flex items-start justify-between gap-3 rounded-lg bg-gray-50 px-3 py-2 dark:bg-neutral-950">
                  <span className="min-w-0"><span className="font-medium">{t.name}</span> <span className="text-xs text-gray-500">{t.id} · {CATEGORY[t.category]}</span><span className="block break-words text-xs text-gray-600 dark:text-neutral-400">{t.body}</span></span>
                  <button onClick={() => removeTemplate(c.id, t)} disabled={busy} className="shrink-0 text-xs text-red-700 underline dark:text-red-300">Remove</button>
                </li>
              ))}
              {(templates[c.id] || []).length === 0 && <li className="text-xs text-gray-500">No DLT templates yet. Without one, nothing can be sent from this number.</li>}
            </ul>
            {tpl.channel === c.id ? (
              <form onSubmit={addTemplate} className="mt-2 grid gap-2 sm:grid-cols-2">
                <input aria-label="DLT template id" required placeholder="DLT template id" value={tpl.id} onChange={(e) => setTpl({ ...tpl, id: e.target.value })} className={input} />
                <input aria-label="Template name" placeholder="Name" value={tpl.name} onChange={(e) => setTpl({ ...tpl, name: e.target.value })} className={input} />
                <textarea aria-label="Registered template text" required placeholder="Registered text, with {#var#} where the values go" value={tpl.body} onChange={(e) => setTpl({ ...tpl, body: e.target.value })} rows={3} className={`${input} sm:col-span-2`} />
                <select aria-label="Template category" value={tpl.category} onChange={(e) => setTpl({ ...tpl, category: e.target.value })} className={input}>{Object.entries(CATEGORY).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
                <div className="flex gap-2"><button disabled={busy} className={primary}>Save template</button><button type="button" onClick={() => setTpl({ ...tpl, channel: null })} className={ghost}>Cancel</button></div>
              </form>
            ) : <button onClick={() => setTpl({ ...tpl, channel: c.id })} className={`${ghost} mt-2`}>Add DLT template</button>}
          </div>
        ))}
      </section>
    </div>
  )
}
