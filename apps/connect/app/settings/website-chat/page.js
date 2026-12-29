'use client'

import { useCallback, useEffect, useState } from 'react'
import { Input, Button, Textarea, FormSkeleton } from '@webfudge/ui'
import { Copy, RefreshCw, MessageCircle, Check } from 'lucide-react'
import { useConnectRole } from '../../../lib/useConnectRole'
import { connectCan } from '../../../lib/roles'
import { listWidgets, createWidget, updateWidget, rotateWidgetKey, installSnippet } from '../../../lib/webchatApi'

const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']

function Field({ label, hint, children }) {
  return (
    <label className="block">
      <span className="mb-1 block text-sm font-medium">{label}</span>
      {children}
      {hint && <span className="mt-1 block text-xs text-ink-2">{hint}</span>}
    </label>
  )
}

/** Visual stand-in for the widget; all values rendered as React text (escaped). */
function Preview({ c }) {
  const color = /^#[0-9a-f]{6}$/i.test(c.brandColor) ? c.brandColor : '#f97316'
  return (
    <div className="mx-auto w-full max-w-[320px] overflow-hidden rounded-card border border-line bg-white shadow-card" aria-label="Widget preview">
      <div className="flex items-center gap-2 px-3 py-3 text-white" style={{ background: color }}>
        {c.logoUrl && /^https:\/\//.test(c.logoUrl) && <img src={c.logoUrl} alt="" className="h-8 w-8 rounded-full bg-white object-cover" />}
        <span className="flex-1 text-sm font-semibold">{c.title}</span>
      </div>
      <div className="space-y-2 bg-canvas p-3 text-sm text-ink">
        <div className="max-w-[85%] rounded-card border border-line bg-white px-3 py-2">{c.greeting}</div>
        <div className="rounded-ctl border border-line bg-white p-2 text-xs text-ink-2">Name · Phone · Email (optional) · privacy consent</div>
        <div className="rounded-ctl px-3 py-2 text-center text-sm font-semibold text-white" style={{ background: color }}>Start chat</div>
        {c.whatsappNumber && <div className="rounded-ctl bg-green-600 px-3 py-2 text-center text-xs font-semibold text-white">Continue on WhatsApp (shown when offline)</div>}
      </div>
    </div>
  )
}

export default function WebsiteChatSettings() {
  const { role } = useConnectRole()
  const [widget, setWidget] = useState(null)
  const [cfg, setCfg] = useState(null)
  const [name, setName] = useState('Website chat')
  const [domains, setDomains] = useState('')
  const [state, setState] = useState({ loading: true, error: '', saved: false, copied: false })

  const apply = useCallback((w) => {
    setWidget(w)
    setCfg(w.config)
    setName(w.name)
    setDomains((w.config.allowedDomains || []).join('\n'))
  }, [])

  useEffect(() => {
    if (!role || !connectCan(role, 'settings')) return
    listWidgets()
      .then((rows) => { if (rows[0]) apply(rows[0]); setState((s) => ({ ...s, loading: false })) })
      .catch((e) => setState((s) => ({ ...s, loading: false, error: e.message })))
  }, [role, apply])

  if (role && !connectCan(role, 'settings')) {
    return <p className="text-sm text-ink-2">Only Admins and Owners can manage the website chat widget.</p>
  }
  const run = (fn) => async () => {
    setState((s) => ({ ...s, error: '', saved: false }))
    try { await fn() } catch (e) { setState((s) => ({ ...s, error: e.message })) }
  }
  const set = (k, v) => setCfg((c) => ({ ...c, [k]: v }))
  const setHours = (k, v) => setCfg((c) => ({ ...c, hours: { ...c.hours, [k]: v } }))
  const toggleDay = (d) => setHours('days', cfg.hours.days.includes(d) ? cfg.hours.days.filter((x) => x !== d) : [...cfg.hours.days, d])

  const doCreate = run(async () => apply(await createWidget({ name })))
  const doSave = run(async () => {
    apply(await updateWidget(widget.id, { name, status: widget.status, config: { ...cfg, allowedDomains: domains.split(/[\s,]+/).filter(Boolean) } }))
    setState((s) => ({ ...s, saved: true }))
  })
  const doRotate = run(async () => {
    if (!window.confirm('Rotate the key? The current snippet stops working until you install the new one.')) return
    apply(await rotateWidgetKey(widget.id))
  })
  const snippet = widget ? installSnippet(widget.widgetKey, typeof window !== 'undefined' ? window.location.origin : '') : ''
  const copy = async () => { await navigator.clipboard.writeText(snippet); setState((s) => ({ ...s, copied: true })); setTimeout(() => setState((s) => ({ ...s, copied: false })), 2000) }

  return (
    <div className="space-y-5">
      <p className="mt-1 text-sm text-ink-2">Add a chat bubble to your website. Visitors become Grow leads (with UTM source) and chat in the shared inbox.</p>
      {state.error && <p role="alert" className="mt-4 rounded-ctl bg-rose-soft px-3 py-2 text-sm text-rose-ink">{state.error}</p>}
      {state.loading && <FormSkeleton card label="Loading website chat" className="mt-6" />}

      {!state.loading && !widget && (
        <div className="mt-6 max-w-md space-y-3">
          <Field label="Widget name"><Input value={name} onChange={(e) => setName(e.target.value)} maxLength={80} /></Field>
          <Button onClick={doCreate} rounded="pill">Create widget</Button>
        </div>
      )}

      {widget && cfg && (
        <div className="mt-6 grid gap-8 lg:grid-cols-[1fr_340px]">
          <div className="space-y-5">
            <section className="rounded-card border border-line p-4">
              <h2 className="text-sm font-semibold">Install</h2>
              <p className="mt-1 text-xs text-ink-2">Paste this once before the closing &lt;/body&gt; tag of your site.</p>
              <pre className="mt-2 overflow-x-auto rounded-ctl bg-ink p-3 text-xs text-gray-100"><code>{snippet}</code></pre>
              <div className="mt-2 flex gap-2">
                <Button onClick={copy} variant="secondary" rounded="pill" size="sm">{state.copied ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />} {state.copied ? 'Copied' : 'Copy snippet'}</Button>
                <Button onClick={doRotate} variant="secondary" rounded="pill" size="sm"><RefreshCw className="h-4 w-4" /> Rotate key</Button>
              </div>
            </section>

            <section className="space-y-4 rounded-card border border-line p-4">
              <h2 className="text-sm font-semibold">Look and wording</h2>
              <div className="grid gap-4 sm:grid-cols-2">
                <Field label="Widget name (internal)"><Input value={name} onChange={(e) => setName(e.target.value)} maxLength={80} /></Field>
                <Field label="Title"><Input value={cfg.title} onChange={(e) => set('title', e.target.value)} maxLength={60} /></Field>
                <Field label="Brand colour"><div className="flex gap-2"><input type="color" aria-label="Pick colour" value={cfg.brandColor} onChange={(e) => set('brandColor', e.target.value)} className="h-9 w-12 rounded border border-line" /><Input value={cfg.brandColor} onChange={(e) => set('brandColor', e.target.value)} maxLength={7} /></div></Field>
                <Field label="Logo URL" hint="https image, optional"><Input value={cfg.logoUrl} onChange={(e) => set('logoUrl', e.target.value)} placeholder="https://" /></Field>
              </div>
              <Field label="Greeting"><Textarea rows={2} value={cfg.greeting} onChange={(e) => set('greeting', e.target.value)} maxLength={300} /></Field>
              <Field label="Offline message"><Textarea rows={2} value={cfg.offlineMessage} onChange={(e) => set('offlineMessage', e.target.value)} maxLength={300} /></Field>
              <Field label="Privacy notice link" hint="Shown next to the consent checkbox"><Input value={cfg.privacyUrl} onChange={(e) => set('privacyUrl', e.target.value)} placeholder="https://yoursite.com/privacy" /></Field>
            </section>

            <section className="space-y-4 rounded-card border border-line p-4">
              <h2 className="text-sm font-semibold">Where it runs</h2>
              <Field label="Allowed domains" hint="One per line (example.com also allows www.example.com). Empty = any website, so set this before going live.">
                <Textarea rows={3} value={domains} onChange={(e) => setDomains(e.target.value)} placeholder="example.com" />
              </Field>
              <Field label="WhatsApp number for the offline button" hint="Digits with country code. Opens wa.me; no provider call."><Input value={cfg.whatsappNumber} onChange={(e) => set('whatsappNumber', e.target.value)} placeholder="919876543210" /></Field>
            </section>

            <section className="space-y-3 rounded-card border border-line p-4">
              <label className="flex items-center gap-2 text-sm font-semibold"><input className="h-4 w-4 shrink-0 accent-accent" type="checkbox" checked={cfg.hours.enabled} onChange={(e) => setHours('enabled', e.target.checked)} /> Business hours (outside them the widget shows the offline message)</label>
              {cfg.hours.enabled && (
                <div className="space-y-3">
                  <div className="flex flex-wrap gap-2" role="group" aria-label="Open days">
                    {DAYS.map((d, i) => (
                      <button key={d} type="button" aria-pressed={cfg.hours.days.includes(i)} onClick={() => toggleDay(i)} className={`rounded-full border px-3 py-1 text-xs ${cfg.hours.days.includes(i) ? 'border-emerald-600 bg-accent text-white' : 'border-line'}`}>{d}</button>
                    ))}
                  </div>
                  <div className="grid gap-3 sm:grid-cols-3">
                    <Field label="From"><Input type="time" value={cfg.hours.start} onChange={(e) => setHours('start', e.target.value)} /></Field>
                    <Field label="To"><Input type="time" value={cfg.hours.end} onChange={(e) => setHours('end', e.target.value)} /></Field>
                    <Field label="Time zone"><Input value={cfg.hours.timezone} onChange={(e) => setHours('timezone', e.target.value)} /></Field>
                  </div>
                </div>
              )}
            </section>

            <div className="flex items-center gap-3">
              <Button onClick={doSave} rounded="pill">Save changes</Button>
              <label className="flex items-center gap-2 text-sm"><input className="h-4 w-4 shrink-0 accent-accent" type="checkbox" checked={widget.status === 'active'} onChange={(e) => setWidget({ ...widget, status: e.target.checked ? 'active' : 'disabled' })} /> Widget enabled</label>
              {state.saved && <span role="status" className="text-sm text-sage-ink">Saved</span>}
            </div>
          </div>

          <aside className="lg:sticky lg:top-6 lg:self-start">
            <h2 className="mb-3 text-sm font-semibold">Live preview</h2>
            <Preview c={cfg} />
          </aside>
        </div>
      )}
    </div>
  )
}
