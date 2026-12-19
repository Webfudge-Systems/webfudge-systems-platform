'use client'

import { SelectField } from '@webfudge/ui'
import { useCallback, useEffect, useState } from 'react'
import Link from 'next/link'
import { broadcastsApi, inboxApi } from '../../lib/api'
import { connectCan } from '../../lib/roles'
import { useConnectRole } from '../../lib/useConnectRole'
import { STATUS_LABEL, SKIP_LABEL, FIELDS, parseCsv } from '../../lib/broadcasts'

export const card = 'rounded-card border border-line bg-white p-5 dark:border-neutral-800 dark:bg-neutral-900'
const input = 'w-full rounded-lg border border-line bg-white px-3 py-2 text-sm dark:border-neutral-700 dark:bg-neutral-950'
const btn = 'rounded-lg px-3 py-2 text-sm font-medium disabled:opacity-50'
const primary = `${btn} bg-accent text-white hover:bg-accent`
const ghost = `${btn} border border-line hover:bg-canvas dark:border-neutral-700 dark:hover:bg-neutral-800`
const Field = ({ label, children, hint }) => (
  <label className="block">
    <span className="mb-1 block text-sm font-medium">{label}</span>
    {children}
    {hint && <span className="mt-1 block text-xs text-ink-2 dark:text-neutral-400">{hint}</span>}
  </label>
)
const SOURCES = ['OTHER', 'WEBSITE', 'REFERRAL', 'WHATSAPP', 'INSTAGRAM', 'MESSENGER', 'ADS', 'EVENT']

export function StatusPill({ status }) {
  const tone = { sending: 'bg-sage text-sage-ink', scheduled: 'bg-sky-100 text-sky-800', paused: 'bg-sand-soft text-sand-ink', completed: 'bg-canvas-2 text-ink', cancelled: 'bg-rose-soft text-rose-ink', draft: 'bg-canvas text-ink-2' }[status] || 'bg-canvas text-ink-2'
  return <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${tone}`}>{STATUS_LABEL[status] || status}</span>
}

function Composer({ channels, onCreated, onCancel }) {
  const [f, setF] = useState({ name: '', channelId: channels[0]?.id || '', audienceType: 'filter', source: '', city: '', search: '', savedViewId: '', csvText: '', templateId: '', templateName: '', category: 'marketing', language: 'en', vars: [], throttle: 60, when: 'now', scheduledAt: '' })
  const [views, setViews] = useState([])
  const [pv, setPv] = useState(null)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value })
  useEffect(() => { broadcastsApi.savedViews().then((r) => setViews(r.data || [])).catch(() => {}) }, [])

  const rows = f.audienceType === 'csv' ? parseCsv(f.csvText) : []
  const csvCols = rows[0] ? Object.keys(rows[0]) : []
  const audience = () => {
    if (f.audienceType === 'saved_view') return { type: 'saved_view', savedViewId: Number(f.savedViewId) }
    if (f.audienceType === 'csv') return { type: 'csv', rows }
    return { type: 'filter', filter: { ...(f.source ? { source: f.source } : {}), ...(f.city ? { city: f.city } : {}), ...(f.search ? { search: f.search } : {}) } }
  }
  const message = () => ({ type: 'template', template: { id: f.templateId.trim(), name: f.templateName.trim() || undefined, language: f.language, category: f.category }, variables: f.vars.filter((v) => v.value) })

  async function preview() {
    setBusy(true); setErr(''); setPv(null)
    try { setPv((await broadcastsApi.preview({ channelId: Number(f.channelId), audience: audience(), message: message().template.id ? message() : undefined })).data) } catch (x) { setErr(x?.message || 'Could not preview the audience.') } finally { setBusy(false) }
  }
  async function submit(e) {
    e.preventDefault()
    setBusy(true); setErr('')
    try {
      const created = (await broadcastsApi.create({ name: f.name, channelId: Number(f.channelId), audience: audience(), message: message(), throttlePerMinute: Number(f.throttle) })).data
      if (f.when === 'later') await broadcastsApi.schedule(created.id, new Date(f.scheduledAt).toISOString())
      else if (f.when === 'now') await broadcastsApi.send(created.id)
      onCreated(created.id)
    } catch (x) { setErr(x?.message || 'Could not create the broadcast.') } finally { setBusy(false) }
  }
  const addVar = () => setF({ ...f, vars: [...f.vars, { source: 'field', value: 'firstName' }] })
  const setVar = (i, patch) => setF({ ...f, vars: f.vars.map((v, j) => (j === i ? { ...v, ...patch } : v)) })

  return (
    <form onSubmit={submit} className={`${card} space-y-4`} data-testid="broadcast-composer">
      <div className="grid gap-3 md:grid-cols-2">
        <Field label="Name"><input required className={input} value={f.name} onChange={set('name')} placeholder="Diwali offer" /></Field>
        <Field label="WhatsApp number">
          <SelectField className={input} value={f.channelId} onChange={set('channelId')} required>
            {channels.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </SelectField>
        </Field>
      </div>

      <fieldset className="space-y-3">
        <legend className="text-sm font-semibold">Audience</legend>
        <SelectField className={input} value={f.audienceType} onChange={set('audienceType')} aria-label="Audience type">
          <option value="filter">Grow contacts (filter)</option>
          <option value="saved_view" disabled={!views.length}>Saved view{views.length ? '' : ' (none saved)'}</option>
          <option value="csv">Upload CSV</option>
        </SelectField>
        {f.audienceType === 'filter' && (
          <div className="grid gap-3 md:grid-cols-3">
            <Field label="Source"><SelectField className={input} value={f.source} onChange={set('source')}><option value="">Any</option>{SOURCES.map((s) => <option key={s}>{s}</option>)}</SelectField></Field>
            <Field label="City"><input className={input} value={f.city} onChange={set('city')} /></Field>
            <Field label="Search name / phone / email"><input className={input} value={f.search} onChange={set('search')} /></Field>
          </div>
        )}
        {f.audienceType === 'saved_view' && (
          <Field label="Saved view" hint="Only the simple field filters of a view are used (status, source, city, state, country, assigned to).">
            <SelectField className={input} value={f.savedViewId} onChange={set('savedViewId')} required><option value="">Choose…</option>{views.map((v) => <option key={v.id} value={v.id}>{v.name}</option>)}</SelectField>
          </Field>
        )}
        {f.audienceType === 'csv' && (
          <Field label="CSV (header row, a phone column)" hint={rows.length ? `${rows.length} rows, columns: ${csvCols.join(', ')}` : 'Paste or upload. Contacts are added to Grow. Marketing messages still go only to contacts who opted in.'}>
            <textarea className={`${input} h-28 font-mono`} value={f.csvText} onChange={set('csvText')} placeholder={'phone,name\n9876543210,Asha'} />
            <input type="file" accept=".csv,text/csv" className="mt-2 text-sm" onChange={async (e) => { const t = await e.target.files?.[0]?.text(); if (t) setF({ ...f, csvText: t }) }} />
          </Field>
        )}
        <div className="flex items-center gap-3">
          <button type="button" className={ghost} disabled={busy} onClick={preview}>Preview audience</button>
          {pv && (
            <p className="text-sm" data-testid="audience-preview">
              <b>{pv.eligible}</b> of {pv.total} will receive it.{' '}
              {Object.entries(pv.skipped).map(([k, n]) => `${n} ${(SKIP_LABEL[k] || k).toLowerCase()}`).join(', ')}
              {!pv.consentChecked && ' Opt-in is checked when sending.'}
            </p>
          )}
        </div>
      </fieldset>

      <fieldset className="space-y-3">
        <legend className="text-sm font-semibold">Message</legend>
        <p className="text-xs text-ink-2 dark:text-neutral-400">Broadcasts use an approved WhatsApp template. The template manager arrives with C7, so enter the approved template id from Gupshup for now.</p>
        <div className="grid gap-3 md:grid-cols-4">
          <Field label="Template id"><input required className={input} value={f.templateId} onChange={set('templateId')} /></Field>
          <Field label="Template name"><input className={input} value={f.templateName} onChange={set('templateName')} /></Field>
          <Field label="Language"><input className={input} value={f.language} onChange={set('language')} /></Field>
          <Field label="Category"><SelectField className={input} value={f.category} onChange={set('category')}><option>marketing</option><option>utility</option></SelectField></Field>
        </div>
        <div className="space-y-2">
          {f.vars.map((v, i) => (
            <div key={i} className="flex items-center gap-2">
              <span className="w-12 text-sm text-ink-2">{`{{${i + 1}}}`}</span>
              <SelectField className={`${input} max-w-[10rem]`} value={v.source} onChange={(e) => setVar(i, { source: e.target.value, value: e.target.value === 'field' ? 'firstName' : '' })}>
                <option value="field">Contact field</option><option value="static">Fixed text</option>{csvCols.length > 0 && <option value="csv">CSV column</option>}
              </SelectField>
              {v.source === 'field' ? (
                <SelectField className={input} value={v.value} onChange={(e) => setVar(i, { value: e.target.value })}>{FIELDS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</SelectField>
              ) : v.source === 'csv' ? (
                <SelectField className={input} value={v.value} onChange={(e) => setVar(i, { value: e.target.value })}><option value="">Choose…</option>{csvCols.map((c) => <option key={c}>{c}</option>)}</SelectField>
              ) : (
                <input className={input} value={v.value} onChange={(e) => setVar(i, { value: e.target.value })} />
              )}
              <button type="button" className={ghost} onClick={() => setF({ ...f, vars: f.vars.filter((_, j) => j !== i) })} aria-label={`Remove variable ${i + 1}`}>Remove</button>
            </div>
          ))}
          <button type="button" className={ghost} onClick={addVar}>Add variable</button>
        </div>
      </fieldset>

      <fieldset className="grid gap-3 md:grid-cols-3">
        <Field label="When">
          <SelectField className={input} value={f.when} onChange={set('when')}><option value="now">Send now</option><option value="later">Schedule</option><option value="draft">Save as draft</option></SelectField>
        </Field>
        {f.when === 'later' && <Field label="Send at"><input type="datetime-local" required className={input} value={f.scheduledAt} onChange={set('scheduledAt')} /></Field>}
        <Field label="Messages per minute" hint="Keep within your number's messaging tier."><input type="number" min="1" max="1000" className={input} value={f.throttle} onChange={set('throttle')} /></Field>
      </fieldset>

      {err && <p role="alert" className="text-sm text-rose-ink">{err}</p>}
      <div className="flex gap-2">
        <button className={primary} disabled={busy}>{f.when === 'now' ? 'Send broadcast' : f.when === 'later' ? 'Schedule broadcast' : 'Save draft'}</button>
        <button type="button" className={ghost} onClick={onCancel}>Cancel</button>
      </div>
    </form>
  )
}

export default function BroadcastsApp() {
  const { role } = useConnectRole()
  const [rows, setRows] = useState(null)
  const [channels, setChannels] = useState([])
  const [composing, setComposing] = useState(false)
  const [err, setErr] = useState('')
  const load = useCallback(() => broadcastsApi.list().then((r) => setRows(r.data || [])).catch((x) => setErr(x?.message || 'Could not load broadcasts.')), [])
  useEffect(() => { load(); inboxApi.channels().then((r) => setChannels((r.data || []).filter((c) => c.type === 'whatsapp'))).catch(() => {}) }, [load])

  if (role && !connectCan(role, 'campaigns')) return <p className="p-6 text-sm">Broadcasts need manager access.</p>
  return (
    <div className="mx-auto max-w-5xl space-y-4 p-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-xl font-semibold">Broadcasts</h1>
          <p className="text-sm text-ink-2 dark:text-neutral-400">Send a WhatsApp template to a Grow audience. Opted-out contacts are left out automatically and replies land in the Inbox.</p>
        </div>
        {!composing && <button className={primary} onClick={() => setComposing(true)} disabled={!channels.length}>New broadcast</button>}
      </div>
      {!channels.length && <p className={`${card} text-sm`}>Connect a WhatsApp number under Settings, then Channels, to send broadcasts.</p>}
      {composing && <Composer channels={channels} onCancel={() => setComposing(false)} onCreated={() => { setComposing(false); load() }} />}
      {err && <p role="alert" className="text-sm text-rose-ink">{err}</p>}
      <div className={`${card} overflow-x-auto p-0`}>
        <table className="w-full text-left text-sm">
          <thead className="border-b border-line text-xs uppercase text-ink-2 dark:border-neutral-800"><tr><th className="px-4 py-2">Name</th><th>Status</th><th>Recipients</th><th>Schedule</th><th>Number</th></tr></thead>
          <tbody>
            {rows === null && <tr><td className="px-4 py-6 text-ink-2" colSpan={5}>Loading…</td></tr>}
            {rows?.length === 0 && <tr><td className="px-4 py-6 text-ink-2" colSpan={5}>No broadcasts yet.</td></tr>}
            {rows?.map((b) => (
              <tr key={b.id} className="border-b border-line last:border-0 dark:border-neutral-800">
                <td className="px-4 py-2"><Link className="font-medium text-sage-ink hover:underline dark:text-emerald-400" href={`/campaigns/${b.id}`}>{b.name}</Link></td>
                <td><StatusPill status={b.status} /></td>
                <td>{b.recipientCount || '–'}</td>
                <td>{b.scheduledAt ? new Date(b.scheduledAt).toLocaleString() : b.startedAt ? new Date(b.startedAt).toLocaleString() : '–'}</td>
                <td>{b.channel?.name}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  )
}
