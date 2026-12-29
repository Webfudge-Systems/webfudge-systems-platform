'use client'

import { useEffect, useState } from 'react'
import { Input, Button, FormSkeleton } from '@webfudge/ui'
import { inboxApi } from '../../../lib/api'
import { connectCan } from '../../../lib/roles'
import { useConnectRole } from '../../../lib/useConnectRole'

const CHANNELS = [['webchat', 'Website chat'], ['whatsapp', 'WhatsApp'], ['sms', 'SMS'], ['email', 'Email'], ['instagram', 'Instagram'], ['messenger', 'Messenger']]
const card = 'rounded-card bg-white p-5 shadow-card'

/** Settings → CRM sync (C9). Admin / Owner only. */
export default function CrmSyncSettings() {
  const { role } = useConnectRole()
  const [s, setS] = useState(null)
  const [msg, setMsg] = useState(null)
  const [busy, setBusy] = useState(false)
  useEffect(() => { if (role && connectCan(role, 'settings')) inboxApi.crmSettings().then((r) => setS(r.data)).catch((e) => setMsg({ text: e.message, error: true })) }, [role])
  if (!role) return null
  if (!connectCan(role, 'settings')) return <p className="text-sm text-ink-2">Only organization Admins and Owners can manage CRM sync.</p>
  if (!s) return msg?.error ? <p className="text-sm text-ink-2">{msg.text}</p> : <FormSkeleton card label="Loading CRM sync" />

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
    <div className="space-y-5">
      <section className={card}>
        <h2 className="text-sm font-semibold">Create a lead for unknown contacts</h2>
        <p className="mt-1 text-xs text-ink-2">When someone new messages you on a channel, create a Grow lead (source = channel) with the first messages, using your lead assignment rules.</p>
        <div className="mt-3 space-y-2">
          {CHANNELS.map(([k, label]) => (
            <label key={k} className="flex items-center gap-2 text-sm"><input className="h-4 w-4 shrink-0 accent-accent" type="checkbox" checked={Boolean(s.autoCreate?.[k])} onChange={(e) => setS({ ...s, autoCreate: { ...s.autoCreate, [k]: e.target.checked } })} />{label}</label>
          ))}
        </div>
      </section>
      <section className={card}>
        <label className="flex items-center gap-2 text-sm font-semibold"><input className="h-4 w-4 shrink-0 accent-accent" type="checkbox" checked={Boolean(s.timelineLogging)} onChange={(e) => setS({ ...s, timelineLogging: e.target.checked })} />Log every message on the Grow timeline</label>
        <p className="mt-1 text-xs text-ink-2">Compact entry per message (direction, channel, preview, link back to the chat). Attachments are referenced, not copied.</p>
      </section>
      <section className={card}>
        <h2 className="text-sm font-semibold">Deals created from chats</h2>
        <div className="mt-3 grid grid-cols-2 gap-3">
          <label className="text-xs text-ink-2">Pipeline id (optional)<Input inputMode="numeric" value={s.defaultPipelineId ?? ''} onChange={(e) => setS({ ...s, defaultPipelineId: e.target.value })} /></label>
          <label className="text-xs text-ink-2">Stage key (optional)<Input value={s.defaultStageKey ?? ''} onChange={(e) => setS({ ...s, defaultStageKey: e.target.value })} /></label>
        </div>
      </section>
      <div className="flex items-center gap-3">
        <Button onClick={save} disabled={busy} rounded="pill">Save</Button>
        {msg ? <span role="status" className={`text-sm ${msg.error ? 'text-rose-ink' : 'text-sage-ink'}`}>{msg.text}</span> : null}
      </div>
    </div>
  )
}
