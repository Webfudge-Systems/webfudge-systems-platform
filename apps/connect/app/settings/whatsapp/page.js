'use client'

import AccountSetup, { ACCOUNT_LINKS } from '../../../components/AccountSetup'
import { useCallback, useEffect, useState } from 'react'
import { Input, Button, ListSkeleton } from '@webfudge/ui'
import { MessageCircle, Copy, RefreshCw } from 'lucide-react'
import { connectCan } from '../../../lib/roles'
import { useConnectRole } from '../../../lib/useConnectRole'
import { STATE_CLASS, STATE_LABEL, missingFields, waCheck, waConnect, waDisconnect, waReconnect, waRotateSecret, waStatus, waValidate, waWebhook } from '../../../lib/whatsappApi'

const card = 'rounded-card bg-white p-5 shadow-card'
const when = (iso) => (iso ? new Date(iso).toLocaleString() : 'never')

function CredentialForm({ provider, values, setValues }) {
  return (
    <div className="space-y-3">
      {provider.fields.map((f) => (
        <div key={f.key}>
          <label className="block text-sm font-medium" htmlFor={`f-${f.key}`}>{f.label}</label>
          <Input id={`f-${f.key}`} type={f.secret ? 'password' : 'text'} autoComplete="off" value={values[f.key] || ''} onChange={(e) => setValues({ ...values, [f.key]: e.target.value })} />
        </div>
      ))}
    </div>
  )
}

function WebhookPanel({ info, onCopy }) {
  return (
    <div className="mt-3 space-y-3 rounded-ctl bg-canvas p-4 text-sm">
      {!info.publicUrlConfigured && <p className="text-sand-ink">This server has no public URL set (PUBLIC_URL), so only the path is shown. Prefix it with your API address.</p>}
      <div>
        <p className="font-medium">Callback URL</p>
        <div className="mt-1 flex gap-2"><code className="min-w-0 flex-1 break-all rounded border border-line bg-white px-2 py-1">{info.url}</code>
          <Button type="button" onClick={() => onCopy(info.url)} variant="secondary" rounded="pill" aria-label="Copy callback URL"><Copy className="h-4 w-4" /></Button></div>
        <p className="mt-1 text-xs text-ink-2">The secret is part of this URL. Treat it like a password.{info.signed ? ' Requests are also checked against your signing secret.' : ''}</p>
      </div>
      <ol className="list-decimal space-y-1 pl-5 text-ink-2">{info.instructions.map((s) => <li key={s}>{s}</li>)}</ol>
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
    <div className="space-y-5">
      <p className="text-sm text-ink-2">Connect a WhatsApp Business number through Gupshup so customer chats arrive in the shared inbox.</p>
      {msg && <p role="status" className={`rounded-ctl px-3 py-2 text-sm ${msg.error ? 'bg-rose-soft text-rose-ink' : 'bg-sage text-sage-ink'}`}>{msg.text}</p>}
      {data?.mode === 'mock' && <p className="rounded-ctl bg-sand-soft px-3 py-2 text-sm text-sand-ink">This server is in test mode: nothing is sent to Gupshup and any credentials pass the check.</p>}

      <section className={card}>
        <h2 className="font-medium">Connected numbers</h2>
        {!data ? <ListSkeleton rows={2} label="Loading numbers" className="mt-2" /> : data.channels.length === 0 ? <p className="mt-2 text-sm text-ink-2">No WhatsApp number connected yet.</p> : (
          <ul className="mt-3 space-y-4">
            {data.channels.map((c) => (
              <li key={c.id} className="rounded-ctl border border-line p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="min-w-0"><p className="truncate font-medium">{c.name}</p><p className="text-sm text-ink-2">{c.number} · {provider?.label || c.provider}</p></div>
                  <span className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${STATE_CLASS[c.state]}`}>{STATE_LABEL[c.state]}</span>
                </div>
                <p className="mt-2 text-sm text-ink-2">{c.help}</p>
                <dl className="mt-2 grid grid-cols-2 gap-x-4 gap-y-1 text-xs text-ink-2">
                  <dt>Credentials last checked</dt><dd>{when(c.health.checkedAt)}</dd>
                  <dt>Last message received</dt><dd>{when(c.lastWebhookAt)}</dd>
                  {c.health.templates !== null && <><dt>Templates on the Gupshup app</dt><dd>{c.health.templates}</dd></>}
                  {c.health.error && <><dt>Last problem</dt><dd className="text-rose-ink">{c.health.error}</dd></>}
                </dl>
                {canManage && (
                  <div className="mt-3 flex flex-wrap gap-2">
                    {c.state === 'disconnected' ? (
                      <Button onClick={() => { setReconnecting(c.id); setAdding(false); setValues({ sourceNumber: (c.number || '').replace(/\D/g, '') }); setChecked(null) }} disabled={busy} rounded="pill">Reconnect</Button>
                    ) : (
                      <>
                        <Button onClick={() => recheck(c)} disabled={busy} variant="secondary" rounded="pill"><RefreshCw className="mr-1 inline h-3.5 w-3.5" aria-hidden="true" />Check now</Button>
                        <Button onClick={() => showWebhook(c)} disabled={busy} variant="secondary" rounded="pill">Show callback URL</Button>
                        <Button onClick={() => rotate(c)} disabled={busy} variant="secondary" rounded="pill">New callback URL</Button>
                        {c.state === 'error' && <Button onClick={() => { setReconnecting(c.id); setAdding(false); setValues({ sourceNumber: (c.number || '').replace(/\D/g, '') }); setChecked(null) }} disabled={busy} variant="secondary" rounded="pill">Update credentials</Button>}
                        <Button onClick={() => disconnect(c)} disabled={busy} variant="secondary" rounded="pill" className="!text-rose-ink">Disconnect</Button>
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

      {!canManage ? <p className="text-sm text-ink-2">Only organization Admins and Owners can connect or change numbers.</p> : formOpen ? (
        <section className={card}>
          <h2 className="font-medium">{reconnecting ? 'Reconnect number' : 'Connect a number'}</h2>
          <AccountSetup
            id="gupshup-whatsapp"
            defaultReady={!!reconnecting}
            title="First, get a Gupshup WhatsApp account"
            intro="Gupshup is the provider that connects your WhatsApp Business number. Create the account, then come back and paste the details."
            steps={[
              { title: 'Create a Gupshup account', text: 'Sign up and verify your email and phone.', links: [ACCOUNT_LINKS.gupshup] },
              { title: 'Create a WhatsApp app and add your number', text: 'In the Gupshup dashboard, create an app, add your business number and finish Meta business verification.' },
              { title: 'Copy the app details', text: 'You will need the app name, app id, API key and the number. Paste them here next.' },
            ]}
          >
          <p className="mt-1 text-sm text-ink-2">Find these in your Gupshup dashboard under your WhatsApp app. We check them with Gupshup before saving, and store them encrypted.</p>
          {provider && (
            <div className="mt-4 space-y-3">
              {!reconnecting && <div><label className="block text-sm font-medium" htmlFor="f-name">Label (optional)</label><Input id="f-name" placeholder="Sales line" value={name} onChange={(e) => setName(e.target.value)} /></div>}
              <CredentialForm provider={provider} values={values} setValues={setValues} />
              {checked && <p className="rounded-ctl bg-sage px-3 py-2 text-sm text-sage-ink">Valid for {checked.number}.</p>}
              <div className="flex flex-wrap gap-2">
                <Button onClick={check} disabled={busy || missing.length > 0} variant="secondary" rounded="pill">Check credentials</Button>
                <Button onClick={reconnecting ? reconnect : connect} disabled={busy || missing.length > 0} rounded="pill">{reconnecting ? 'Reconnect' : 'Connect number'}</Button>
                <Button onClick={reset} disabled={busy} variant="secondary" rounded="pill">Cancel</Button>
              </div>
            </div>
          )}
          </AccountSetup>
        </section>
      ) : (
        <Button onClick={() => { setAdding(true); setValues({}); setChecked(null) }} disabled={busy || !provider} rounded="pill" className="self-start">Connect a number</Button>
      )}
    </div>
  )
}
