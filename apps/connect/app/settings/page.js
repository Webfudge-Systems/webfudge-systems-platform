'use client'

import { SelectField } from '@webfudge/ui'
import { useCallback, useEffect, useState } from 'react'
import { ShieldCheck } from 'lucide-react'
import { api } from '../../lib/api'
import { connectCan } from '../../lib/roles'
import { useConnectRole } from '../../lib/useConnectRole'

const CHANNELS = ['whatsapp', 'sms', 'email', 'instagram', 'messenger']
const STATUS_LABEL = { opted_in: 'Opted in', opted_out: 'Opted out', unknown: 'No record' }
const card = 'rounded-card border border-line bg-white p-5 dark:border-neutral-800 dark:bg-neutral-900'
const input = 'w-full rounded-lg border border-line bg-white px-3 py-2 text-sm dark:border-neutral-700 dark:bg-neutral-950'
const btn = 'rounded-lg px-3 py-2 text-sm font-medium disabled:opacity-50'
const nameOf = (c) => [c.firstName, c.lastName].filter(Boolean).join(' ') || c.phone || c.email || `Contact ${c.id}`

export default function SettingsPage() {
  const { role } = useConnectRole()
  const [settings, setSettings] = useState(null)
  const [msg, setMsg] = useState(null)
  const [term, setTerm] = useState('')
  const [results, setResults] = useState([])
  const [contact, setContact] = useState(null)
  const [consent, setConsent] = useState([])
  const [form, setForm] = useState({ channelType: 'whatsapp', status: 'opted_in', reason: '' })
  const [busy, setBusy] = useState(false)

  const flash = (text, error = false) => setMsg({ text, error })
  const run = async (fn) => {
    setBusy(true)
    setMsg(null)
    try { await fn() } catch (e) { flash(e.message, true) } finally { setBusy(false) }
  }
  useEffect(() => { if (role && connectCan(role, 'settings')) api('/connect-consent/settings').then(setSettings).catch((e) => flash(e.message, true)) }, [role])

  const loadConsent = useCallback(async (c) => setConsent((await api(`/connect-consent/contacts/${c.id}`)).consent), [])

  if (!role) return null
  if (!connectCan(role, 'settings')) return <p className="p-8 text-sm text-ink-2 dark:text-neutral-400">Only organization Admins and Owners can manage messaging and consent.</p>
  if (!settings) return <p className="p-8 text-sm text-ink-2">{msg?.error ? msg.text : 'Loading…'}</p>

  const save = () => run(async () => {
    const days = String(settings.retentionDays ?? '').trim()
    setSettings(await api('/connect-consent/settings', { method: 'PUT', body: { retentionDays: days === '' ? null : Number(days), requireOptInForMarketing: settings.requireOptInForMarketing, blockNonMarketingOnOptOut: settings.blockNonMarketingOnOptOut } }))
    flash('Settings saved')
  })
  const search = (e) => { e.preventDefault(); run(async () => { setResults(await api(`/connect-consent/contacts?search=${encodeURIComponent(term)}`)); setContact(null) }) }
  const pick = (c) => run(async () => { setContact(c); await loadConsent(c) })
  const change = () => run(async () => {
    setConsent((await api(`/connect-consent/contacts/${contact.id}/consent`, { method: 'PUT', body: form })).consent)
    setForm({ ...form, reason: '' })
    flash('Consent updated and logged')
  })
  const exportData = () => run(async () => {
    const data = await api(`/connect-consent/contacts/${contact.id}/export`)
    const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }))
    const a = Object.assign(document.createElement('a'), { href: url, download: `contact-${contact.id}-messaging-data.json` })
    a.click()
    URL.revokeObjectURL(url)
    flash('Export downloaded and logged')
  })
  const erase = () => {
    if (!window.confirm(`Permanently delete all messages, conversations and identities for ${nameOf(contact)}? This cannot be undone. The contact's opt-out status is kept so they are never messaged by mistake.`)) return
    run(async () => { const r = await api(`/connect-consent/contacts/${contact.id}?confirm=yes`, { method: 'DELETE' }); await loadConsent(contact); flash(`Deleted ${r.messages} message(s), ${r.conversations} conversation(s), ${r.identities} identity link(s)`) })
  }

  return (
    <div className="mx-auto max-w-3xl space-y-6 px-6 py-8">
      <header className="flex items-center gap-3">
        <ShieldCheck className="h-6 w-6 text-sage-ink" aria-hidden="true" />
        <div>
          <h1 className="text-xl font-semibold tracking-tight">Messaging &amp; consent</h1>
          <p className="text-sm text-ink-2 dark:text-neutral-400">Opt-in rules, message retention and data requests (DPDP Act).</p>
        </div>
      </header>
      {msg && <p role="status" className={`rounded-lg px-3 py-2 text-sm ${msg.error ? 'bg-rose-soft text-rose-ink dark:bg-red-950 dark:text-red-300' : 'bg-sage text-sage-ink dark:bg-emerald-950 dark:text-emerald-300'}`}>{msg.text}</p>}

      <section className={card}>
        <h2 className="font-medium">Policy</h2>
        <label className="mt-3 flex items-start gap-2 text-sm"><input type="checkbox" className="mt-1" checked={settings.requireOptInForMarketing} onChange={(e) => setSettings({ ...settings, requireOptInForMarketing: e.target.checked })} />
          <span>Marketing messages need explicit opt-in <span className="block text-ink-2 dark:text-neutral-400">Contacts who have opted out never receive marketing, whatever this says.</span></span></label>
        <label className="mt-3 flex items-start gap-2 text-sm"><input type="checkbox" className="mt-1" checked={settings.blockNonMarketingOnOptOut} onChange={(e) => setSettings({ ...settings, blockNonMarketingOnOptOut: e.target.checked })} />
          <span>Also block service and utility messages after an opt-out</span></label>
        <label className="mt-4 block text-sm font-medium" htmlFor="ret">Keep messages for (days)</label>
        <input id="ret" type="number" min="1" max="3650" className={`${input} mt-1 max-w-[12rem]`} placeholder="Forever" value={settings.retentionDays ?? ''} onChange={(e) => setSettings({ ...settings, retentionDays: e.target.value })} />
        <p className="mt-1 text-xs text-ink-2 dark:text-neutral-400">Older messages are deleted daily. Leave empty to keep messages forever.</p>
        <button onClick={save} disabled={busy} className={`${btn} mt-4 bg-accent text-white hover:bg-accent`}>Save settings</button>
      </section>

      <section className={card}>
        <h2 className="font-medium">Contact consent and data</h2>
        <form onSubmit={search} className="mt-3 flex gap-2">
          <input aria-label="Search contacts" className={input} placeholder="Search by name, phone or email" value={term} onChange={(e) => setTerm(e.target.value)} />
          <button disabled={busy || term.trim().length < 2} className={`${btn} border border-line dark:border-neutral-700`}>Search</button>
        </form>
        {!contact && results.length > 0 && <ul className="mt-3 divide-y divide-line text-sm dark:divide-neutral-800">{results.map((c) => (
          <li key={c.id}><button onClick={() => pick(c)} className="flex w-full justify-between py-2 text-left hover:text-sage-ink"><span>{nameOf(c)}</span><span className="text-ink-2">{c.phone || c.email}</span></button></li>))}</ul>}
        {contact && (
          <div className="mt-4 space-y-4">
            <div className="flex items-center justify-between"><p className="font-medium">{nameOf(contact)}</p><button onClick={() => setContact(null)} className="text-sm text-ink-2 underline">Back to results</button></div>
            <table className="w-full text-sm"><thead><tr className="text-left text-ink-2"><th className="py-1 font-normal">Channel</th><th className="font-normal">Status</th><th className="font-normal">Source</th><th className="font-normal">Changed</th></tr></thead>
              <tbody>{consent.length === 0 && <tr><td colSpan="4" className="py-2 text-ink-2">No consent recorded. Marketing is blocked.</td></tr>}
                {consent.map((r) => <tr key={r.channelType}><td className="py-1 capitalize">{r.channelType}</td><td>{STATUS_LABEL[r.status]}</td><td>{r.source || '-'}</td><td>{r.changedAt ? new Date(r.changedAt).toLocaleString() : '-'}</td></tr>)}</tbody></table>
            <div className="grid gap-2 sm:grid-cols-3">
              <SelectField aria-label="Channel" className={input} value={form.channelType} onChange={(e) => setForm({ ...form, channelType: e.target.value })}>{CHANNELS.map((c) => <option key={c}>{c}</option>)}</SelectField>
              <SelectField aria-label="New status" className={input} value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value })}><option value="opted_in">Opted in</option><option value="opted_out">Opted out</option></SelectField>
              <button onClick={change} disabled={busy || !form.reason.trim()} className={`${btn} bg-accent text-white hover:bg-accent`}>Update consent</button>
            </div>
            <input aria-label="Reason" className={input} placeholder="Reason (required, kept in the audit log)" value={form.reason} onChange={(e) => setForm({ ...form, reason: e.target.value })} />
            <div className="flex gap-2 border-t border-line pt-4 dark:border-neutral-800">
              <button onClick={exportData} disabled={busy} className={`${btn} border border-line dark:border-neutral-700`}>Export data (JSON)</button>
              <button onClick={erase} disabled={busy} className={`${btn} border border-red-300 text-rose-ink dark:border-red-800 dark:text-red-300`}>Delete messaging data</button>
            </div>
          </div>
        )}
      </section>
    </div>
  )
}
