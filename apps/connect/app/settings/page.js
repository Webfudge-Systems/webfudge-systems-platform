'use client'

import { SelectField, Input, Button, FormSkeleton } from '@webfudge/ui'
import { useCallback, useEffect, useState } from 'react'
import { ShieldCheck } from 'lucide-react'
import { api } from '../../lib/api'
import { connectCan } from '../../lib/roles'
import { useConnectRole } from '../../lib/useConnectRole'

const CHANNELS = ['whatsapp', 'sms', 'email', 'instagram', 'messenger']
const STATUS_LABEL = { opted_in: 'Opted in', opted_out: 'Opted out', unknown: 'No record' }
const card = 'rounded-card bg-white p-5 shadow-card'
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
  if (!connectCan(role, 'settings')) return <p className="text-sm text-ink-2">Only organization Admins and Owners can manage messaging and consent.</p>
  if (!settings) return msg?.error ? <p className="text-sm text-ink-2">{msg.text}</p> : <FormSkeleton card label="Loading settings" />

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
    <div className="space-y-5">
      <p className="text-sm text-ink-2">Opt-in rules, message retention and data requests (DPDP Act).</p>
      {msg && <p role="status" className={`rounded-ctl px-3 py-2 text-sm ${msg.error ? 'bg-rose-soft text-rose-ink' : 'bg-sage text-sage-ink'}`}>{msg.text}</p>}

      <section className={card}>
        <h2 className="font-medium">Policy</h2>
        <label className="mt-3 flex items-start gap-2 text-sm"><input type="checkbox" className="mt-1 h-4 w-4 shrink-0 accent-accent" checked={settings.requireOptInForMarketing} onChange={(e) => setSettings({ ...settings, requireOptInForMarketing: e.target.checked })} />
          <span>Marketing messages need explicit opt-in <span className="block text-ink-2">Contacts who have opted out never receive marketing, whatever this says.</span></span></label>
        <label className="mt-3 flex items-start gap-2 text-sm"><input type="checkbox" className="mt-1 h-4 w-4 shrink-0 accent-accent" checked={settings.blockNonMarketingOnOptOut} onChange={(e) => setSettings({ ...settings, blockNonMarketingOnOptOut: e.target.checked })} />
          <span>Also block service and utility messages after an opt-out</span></label>
        <label className="mt-4 block text-sm font-medium" htmlFor="ret">Keep messages for (days)</label>
        <Input id="ret" type="number" min="1" max="3650" containerClassName="max-w-[12rem]" placeholder="Forever" value={settings.retentionDays ?? ''} onChange={(e) => setSettings({ ...settings, retentionDays: e.target.value })} />
        <p className="mt-1 text-xs text-ink-2">Older messages are deleted daily. Leave empty to keep messages forever.</p>
        <Button onClick={save} disabled={busy} rounded="pill" className="mt-4">Save settings</Button>
      </section>

      <section className={card}>
        <h2 className="font-medium">Contact consent and data</h2>
        <form onSubmit={search} className="mt-3 flex gap-2">
          <Input aria-label="Search contacts" placeholder="Search by name, phone or email" value={term} onChange={(e) => setTerm(e.target.value)} />
          <Button disabled={busy || term.trim().length < 2} variant="secondary" rounded="pill">Search</Button>
        </form>
        {!contact && results.length > 0 && <ul className="mt-3 divide-y divide-line text-sm">{results.map((c) => (
          <li key={c.id}><button onClick={() => pick(c)} className="flex w-full justify-between py-2 text-left hover:text-sage-ink"><span>{nameOf(c)}</span><span className="text-ink-2">{c.phone || c.email}</span></button></li>))}</ul>}
        {contact && (
          <div className="mt-4 space-y-4">
            <div className="flex items-center justify-between"><p className="font-medium">{nameOf(contact)}</p><Button onClick={() => setContact(null)} variant="ghost" rounded="pill" size="sm">Back to results</Button></div>
            <table className="w-full text-sm"><thead><tr className="text-left text-ink-2"><th className="py-1 font-normal">Channel</th><th className="font-normal">Status</th><th className="font-normal">Source</th><th className="font-normal">Changed</th></tr></thead>
              <tbody>{consent.length === 0 && <tr><td colSpan="4" className="py-2 text-ink-2">No consent recorded. Marketing is blocked.</td></tr>}
                {consent.map((r) => <tr key={r.channelType}><td className="py-1 capitalize">{r.channelType}</td><td>{STATUS_LABEL[r.status]}</td><td>{r.source || '-'}</td><td>{r.changedAt ? new Date(r.changedAt).toLocaleString() : '-'}</td></tr>)}</tbody></table>
            <div className="grid gap-2 sm:grid-cols-3">
              <SelectField aria-label="Channel" value={form.channelType} onChange={(e) => setForm({ ...form, channelType: e.target.value })}>{CHANNELS.map((c) => <option key={c}>{c}</option>)}</SelectField>
              <SelectField aria-label="New status" value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value })}><option value="opted_in">Opted in</option><option value="opted_out">Opted out</option></SelectField>
              <Button onClick={change} disabled={busy || !form.reason.trim()} rounded="pill">Update consent</Button>
            </div>
            <Input aria-label="Reason" placeholder="Reason (required, kept in the audit log)" value={form.reason} onChange={(e) => setForm({ ...form, reason: e.target.value })} />
            <div className="flex gap-2 border-t border-line pt-4">
              <Button onClick={exportData} disabled={busy} variant="secondary" rounded="pill">Export data (JSON)</Button>
              <Button onClick={erase} disabled={busy} variant="secondary" rounded="pill" className="!text-rose-ink">Delete messaging data</Button>
            </div>
          </div>
        )}
      </section>
    </div>
  )
}
