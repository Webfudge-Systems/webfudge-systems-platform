'use client'

import { useCallback, useEffect, useState } from 'react'
import { MessageCircle, Copy, RefreshCw } from 'lucide-react'
import { connectCan } from '../../../lib/roles'
import { useConnectRole } from '../../../lib/useConnectRole'
import { STATE_CLASS, STATE_LABEL, missingFields, waCheck, waConnect, waDisconnect, waReconnect, waRotateSecret, waStatus, waValidate, waWebhook } from '../../../lib/whatsappApi'

const card = 'rounded-xl border border-gray-200 bg-white p-5 dark:border-neutral-800 dark:bg-neutral-900'
const input = 'w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm dark:border-neutral-700 dark:bg-neutral-950'
const btn = 'rounded-lg px-3 py-2 text-sm font-medium disabled:opacity-50'
const primary = `${btn} bg-emerald-600 text-white hover:bg-emerald-700`
const ghost = `${btn} border border-gray-300 dark:border-neutral-700`
const when = (iso) => (iso ? new Date(iso).toLocaleString() : 'never')

function CredentialForm({ provider, values, setValues }) {
  return (
    <div className="space-y-3">
      {provider.fields.map((f) => (
        <div key={f.key}>
          <label className="block text-sm font-medium" htmlFor={`f-${f.key}`}>{f.label}</label>
          <input id={`f-${f.key}`} className={`${input} mt-1`} type={f.secret ? 'password' : 'text'} autoComplete="off" value={values[f.key] || ''} onChange={(e) => setValues({ ...values, [f.key]: e.target.value })} />
        </div>
      ))}
    </div>
  )
}

function WebhookPanel({ info, onCopy }) {
  return (
    <div className="mt-3 space-y-3 rounded-lg bg-gray-50 p-4 text-sm dark:bg-neutral-950">
      {!info.publicUrlConfigured && <p className="text-amber-700 dark:text-amber-300">This server has no public URL set (PUBLIC_URL), so only the path is shown. Prefix it with your API address.</p>}
      <div>
        <p className="font-medium">Callback URL</p>
        <div className="mt-1 flex gap-2"><code className="min-w-0 flex-1 break-all rounded border border-gray-200 bg-white px-2 py-1 dark:border-neutral-700 dark:bg-neutral-900">{info.url}</code>
          <button type="button" onClick={() => onCopy(info.url)} className={ghost} aria-label="Copy callback URL"><Copy className="h-4 w-4" /></button></div>
        <p className="mt-1 text-xs text-gray-500 dark:text-neutral-400">The secret is part of this URL. Treat it like a password.{info.signed ? ' Requests are also checked against your signing secret.' : ''}</p>
      </div>
      <ol className="list-decimal space-y-1 pl-5 text-gray-700 dark:text-neutral-300">{info.instructions.map((s) => <li key={s}>{s}</li>)}</ol>
    </div>
  )
}

export default function WhatsAppSetupPage() {
  const { role } = useConnectRole()
  const [data, setData] = useState(null)
  const [msg, setMsg] = useState(null)
  const [busy, setBusy] = useState(false)
  const [adding, setAdding] = useState(false)
  const [name, setName] = useState('')
  const [values, setValues] = useState({})
  const [checked, setChecked] = useState(null) // result of "Check credentials"
  const [webhooks, setWebhooks] = useState({}) // channel id -> webhook info (loaded on demand)
  const [reconnecting, setReconnecting] = useState(null)

  const flash = (text, error = false) => setMsg({ text, error })
  const run = async (fn) => {
    setBusy(true)
    setMsg(null)
    try { await fn() } catch (e) { flash(e.message, true) } finally { setBusy(false) }
  }
  const load = useCallback(async () => setData(await waStatus()), [])
  const copy = (t) => navigator.clipboard?.writeText(t).then(() => flash('Copied'), () => flash('Copy failed. Select the text and copy it.', true))
  const canManage = role && connectCan(role, 'settings')

  useEffect(() => { if (role) run(load) }, [role, load])
  // While a channel waits for its first message, look for it every 8 seconds.
  useEffect(() => {
    if (!data?.channels.some((c) => c.state === 'awaiting_webhook')) return undefined
    const t = setInterval(() => load().catch(() => {}), 8000)
    return () => clearInterval(t)
  }, [data, load])

  if (!role) return null
  const provider = data?.providers.find((p) => p.available)
  const reset = () => { setAdding(false); setReconnecting(null); setValues({}); setName(''); setChecked(null) }
  const missing = provider ? missingFields(provider, values) : []

  const check = () => run(async () => { setChecked(await waValidate(provider.provider, values)); flash('Credentials are valid') })
  const connect = () => run(async () => {
    const r = await waConnect(provider.provider, name, values)
    setWebhooks({ ...webhooks, [r.channel.id]: r.webhook })
    reset()
    await load()
    flash('Number connected. Now paste the callback URL into Gupshup.')
  })
  const reconnect = () => run(async () => {
    const r = await waReconnect(reconnecting, values)
    setWebhooks({ ...webhooks, [r.channel.id]: r.webhook })
    reset()
    await load()
    flash('Reconnected with a new callback URL. Update it in Gupshup.')
  })
  const showWebhook = (c) => run(async () => setWebhooks({ ...webhooks, [c.id]: await waWebhook(c.id) }))
  const recheck = (c) => run(async () => { await waCheck(c.id); await load(); flash('Checked') })
  const rotate = (c) => {
    if (!window.confirm('Create a new callback URL? The current one stops working immediately until you update it in Gupshup.')) return
    run(async () => { const r = await waRotateSecret(c.id); setWebhooks({ ...webhooks, [c.id]: r.webhook }); await load(); flash('New callback URL created') })
  }
  const disconnect = (c) => {
    if (!window.confirm(`Disconnect ${c.number || c.name}? Messages stop in both directions and the saved credentials are deleted. Conversations are kept.`)) return
    run(async () => { await waDisconnect(c.id); setWebhooks({ ...webhooks, [c.id]: undefined }); await load(); flash('Disconnected') })
  }

  const formOpen = adding || reconnecting
  return (
    <div className="mx-auto max-w-3xl space-y-6 px-6 py-8">
      <header className="flex items-center gap-3">
        <MessageCircle className="h-6 w-6 text-emerald-600" aria-hidden="true" />
        <div>
          <h1 className="text-xl font-semibold tracking-tight">WhatsApp number</h1>
          <p className="text-sm text-gray-600 dark:text-neutral-400">Connect a WhatsApp Business number through Gupshup so customer chats arrive in the shared inbox.</p>
        </div>
      </header>
      {msg && <p role="status" className={`rounded-lg px-3 py-2 text-sm ${msg.error ? 'bg-red-50 text-red-700 dark:bg-red-950 dark:text-red-300' : 'bg-emerald-50 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300'}`}>{msg.text}</p>}
      {data?.mode === 'mock' && <p className="rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-800 dark:bg-amber-950 dark:text-amber-300">This server is in test mode: nothing is sent to Gupshup and any credentials pass the check.</p>}

      <section className={card}>
        <h2 className="font-medium">Connected numbers</h2>
        {!data ? <p className="mt-2 text-sm text-gray-500">Loading…</p> : data.channels.length === 0 ? <p className="mt-2 text-sm text-gray-500">No WhatsApp number connected yet.</p> : (
          <ul className="mt-3 space-y-4">
            {data.channels.map((c) => (
              <li key={c.id} className="rounded-lg border border-gray-100 p-4 dark:border-neutral-800">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="min-w-0"><p className="truncate font-medium">{c.name}</p><p className="text-sm text-gray-500 dark:text-neutral-400">{c.number} · {provider?.label || c.provider}</p></div>
                  <span className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${STATE_CLASS[c.state]}`}>{STATE_LABEL[c.state]}</span>
                </div>
                <p className="mt-2 text-sm text-gray-700 dark:text-neutral-300">{c.help}</p>
                <dl className="mt-2 grid grid-cols-2 gap-x-4 gap-y-1 text-xs text-gray-500 dark:text-neutral-400">
                  <dt>Credentials last checked</dt><dd>{when(c.health.checkedAt)}</dd>
                  <dt>Last message received</dt><dd>{when(c.lastWebhookAt)}</dd>
                  {c.health.templates !== null && <><dt>Templates on the Gupshup app</dt><dd>{c.health.templates}</dd></>}
                  {c.health.error && <><dt>Last problem</dt><dd className="text-red-600 dark:text-red-300">{c.health.error}</dd></>}
                </dl>
                {canManage && (
                  <div className="mt-3 flex flex-wrap gap-2">
                    {c.state === 'disconnected' ? (
                      <button onClick={() => { setReconnecting(c.id); setAdding(false); setValues({ sourceNumber: (c.number || '').replace(/\D/g, '') }); setChecked(null) }} disabled={busy} className={primary}>Reconnect</button>
                    ) : (
                      <>
                        <button onClick={() => recheck(c)} disabled={busy} className={ghost}><RefreshCw className="mr-1 inline h-3.5 w-3.5" aria-hidden="true" />Check now</button>
                        <button onClick={() => showWebhook(c)} disabled={busy} className={ghost}>Show callback URL</button>
                        <button onClick={() => rotate(c)} disabled={busy} className={ghost}>New callback URL</button>
                        {c.state === 'error' && <button onClick={() => { setReconnecting(c.id); setAdding(false); setValues({ sourceNumber: (c.number || '').replace(/\D/g, '') }); setChecked(null) }} disabled={busy} className={ghost}>Update credentials</button>}
                        <button onClick={() => disconnect(c)} disabled={busy} className={`${btn} border border-red-300 text-red-700 dark:border-red-800 dark:text-red-300`}>Disconnect</button>
                      </>
                    )}
                  </div>
                )}
                {webhooks[c.id] && <WebhookPanel info={webhooks[c.id]} onCopy={copy} />}
              </li>
            ))}
          </ul>
        )}
      </section>

      {!canManage ? <p className="text-sm text-gray-600 dark:text-neutral-400">Only organization Admins and Owners can connect or change numbers.</p> : formOpen ? (
        <section className={card}>
          <h2 className="font-medium">{reconnecting ? 'Reconnect number' : 'Connect a number'}</h2>
          <p className="mt-1 text-sm text-gray-600 dark:text-neutral-400">Find these in your Gupshup dashboard under your WhatsApp app. We check them with Gupshup before saving, and store them encrypted.</p>
          {provider && (
            <div className="mt-4 space-y-3">
              {!reconnecting && <div><label className="block text-sm font-medium" htmlFor="f-name">Label (optional)</label><input id="f-name" className={`${input} mt-1`} placeholder="Sales line" value={name} onChange={(e) => setName(e.target.value)} /></div>}
              <CredentialForm provider={provider} values={values} setValues={setValues} />
              {checked && <p className="rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300">Valid for {checked.number}.</p>}
              <div className="flex flex-wrap gap-2">
                <button onClick={check} disabled={busy || missing.length > 0} className={ghost}>Check credentials</button>
                <button onClick={reconnecting ? reconnect : connect} disabled={busy || missing.length > 0} className={primary}>{reconnecting ? 'Reconnect' : 'Connect number'}</button>
                <button onClick={reset} disabled={busy} className={ghost}>Cancel</button>
              </div>
            </div>
          )}
        </section>
      ) : (
        <button onClick={() => { setAdding(true); setValues({}); setChecked(null) }} disabled={busy || !provider} className={`${primary} self-start`}>Connect a number</button>
      )}
    </div>
  )
}
