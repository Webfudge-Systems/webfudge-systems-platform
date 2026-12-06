'use client'

import { useEffect, useState } from 'react'
import { inboxApi } from '../../../lib/api'
import { connectCan } from '../../../lib/roles'
import { useConnectRole } from '../../../lib/useConnectRole'

const CHANNELS = [['webchat', 'Website chat'], ['whatsapp', 'WhatsApp'], ['sms', 'SMS'], ['email', 'Email'], ['instagram', 'Instagram'], ['messenger', 'Messenger']]
const card = 'rounded-xl border border-gray-200 bg-white p-5 dark:border-neutral-800 dark:bg-neutral-900'
const input = 'w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm dark:border-neutral-700 dark:bg-neutral-950'

/** Settings → CRM sync (C9). Admin / Owner only. */
export default function CrmSyncSettings() {
  const { role } = useConnectRole()
  const [s, setS] = useState(null)
  const [msg, setMsg] = useState(null)
  const [busy, setBusy] = useState(false)
  useEffect(() => { if (role && connectCan(role, 'settings')) inboxApi.crmSettings().then((r) => setS(r.data)).catch((e) => setMsg({ text: e.message, error: true })) }, [role])
  if (!role) return null
  if (!connectCan(role, 'settings')) return <p className="p-8 text-sm text-gray-600 dark:text-neutral-400">Only organization Admins and Owners can manage CRM sync.</p>
  if (!s) return <p className="p-8 text-sm text-gray-500">{msg?.error ? msg.text : 'Loading…'}</p>

  const save = async () => {
    setBusy(true)
    setMsg(null)
    try {
      const r = await inboxApi.saveCrmSettings({ autoCreate: s.autoCreate, timelineLogging: s.timelineLogging, defaultPipelineId: s.defaultPipelineId || null, defaultStageKey: s.defaultStageKey || null })
      setS(r.data)
      setMsg({ text: 'Saved' })
    } catch (e) { setMsg({ text: e.message, error: true }) } finally { setBusy(false) }
  }
  return (
    <div className="mx-auto max-w-2xl space-y-5 p-6">
      <h1 className="text-lg font-semibold">CRM sync</h1>
      <section className={card}>
        <h2 className="text-sm font-semibold">Create a lead for unknown contacts</h2>
        <p className="mt-1 text-xs text-gray-500">When someone new messages you on a channel, create a Grow lead (source = channel) with the first messages, using your lead assignment rules.</p>
        <div className="mt-3 space-y-2">
          {CHANNELS.map(([k, label]) => (
            <label key={k} className="flex items-center gap-2 text-sm"><input type="checkbox" checked={Boolean(s.autoCreate?.[k])} onChange={(e) => setS({ ...s, autoCreate: { ...s.autoCreate, [k]: e.target.checked } })} />{label}</label>
          ))}
        </div>
      </section>
      <section className={card}>
        <label className="flex items-center gap-2 text-sm font-semibold"><input type="checkbox" checked={Boolean(s.timelineLogging)} onChange={(e) => setS({ ...s, timelineLogging: e.target.checked })} />Log every message on the Grow timeline</label>
        <p className="mt-1 text-xs text-gray-500">Compact entry per message (direction, channel, preview, link back to the chat). Attachments are referenced, not copied.</p>
      </section>
      <section className={card}>
        <h2 className="text-sm font-semibold">Deals created from chats</h2>
        <div className="mt-3 grid grid-cols-2 gap-3">
          <label className="text-xs text-gray-500">Pipeline id (optional)<input className={input} inputMode="numeric" value={s.defaultPipelineId ?? ''} onChange={(e) => setS({ ...s, defaultPipelineId: e.target.value })} /></label>
          <label className="text-xs text-gray-500">Stage key (optional)<input className={input} value={s.defaultStageKey ?? ''} onChange={(e) => setS({ ...s, defaultStageKey: e.target.value })} /></label>
        </div>
      </section>
      <div className="flex items-center gap-3">
        <button onClick={save} disabled={busy} className="rounded-lg bg-gray-900 px-4 py-2 text-sm font-medium text-white disabled:opacity-50 dark:bg-neutral-100 dark:text-neutral-900">Save</button>
        {msg ? <span role="status" className={`text-sm ${msg.error ? 'text-red-600' : 'text-green-600'}`}>{msg.text}</span> : null}
      </div>
    </div>
  )
}
