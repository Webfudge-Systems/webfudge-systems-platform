'use client'

import { useState } from 'react'
import { AlertTriangle, CheckCircle2, Clock, Copy } from 'lucide-react'
import { Badge, Button, Card, Checkbox, Input, PlanGate, SelectField, Textarea } from '@webfudge/ui'
import { AccessNote, Notice, Page } from '../../../components/shared'
import { aiFeaturesApi } from '../../../lib/aiFeaturesApi'
import { connectCan } from '../../../lib/roles'
import { useConnectRole } from '../../../lib/useConnectRole'

const LANGS = [['en', 'English'], ['hi', 'हिन्दी'], ['hinglish', 'Hinglish']]
const Field = ({ label, children }) => <label className="block"><span className="mb-1.5 block text-xs font-medium text-ink-2">{label}</span>{children}</label>

function Writer() {
  const [f, setF] = useState({ goal: '', audience: '', tone: 'friendly and professional', offer: '', category: 'marketing', count: 2, languages: ['en', 'hi'] })
  const [out, setOut] = useState(null)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value })
  const toggle = (l) => setF({ ...f, languages: f.languages.includes(l) ? f.languages.filter((x) => x !== l) : [...f.languages, l] })
  async function run(e) {
    e.preventDefault()
    setBusy(true); setErr(''); setOut(null)
    try { setOut(await aiFeaturesApi.writer({ ...f, count: Number(f.count) })) } catch (x) { setErr(x?.message || 'Could not write copy.') } finally { setBusy(false) }
  }
  return (
    <div className="space-y-4">
      <Card title="Write copy"><form onSubmit={run} className="space-y-4">
        <Field label="Goal"><Textarea required rows={2} value={f.goal} onChange={set('goal')} placeholder="Announce our Diwali sale with free delivery above ₹999" /></Field>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Audience"><Input value={f.audience} onChange={set('audience')} placeholder="Repeat customers in Pune" /></Field>
          <Field label="Tone"><Input value={f.tone} onChange={set('tone')} /></Field>
          <Field label="Offer or details (only facts you want used)"><Input value={f.offer} onChange={set('offer')} /></Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Category"><SelectField value={f.category} onChange={set('category')}><option value="marketing">Marketing</option><option value="utility">Utility</option></SelectField></Field>
            <Field label="Variants per language"><SelectField value={f.count} onChange={set('count')}>{[1, 2, 3].map((n) => <option key={n}>{n}</option>)}</SelectField></Field>
          </div>
        </div>
        <fieldset className="flex flex-wrap gap-3"><legend className="mb-1 text-sm font-medium">Languages</legend>
          {LANGS.map(([k, l]) => <Checkbox key={k} checked={f.languages.includes(k)} onChange={() => toggle(k)} label={l} />)}
        </fieldset>
        <div className="flex items-center gap-3">
          <Button type="submit" rounded="pill" disabled={busy || !f.goal.trim() || !f.languages.length}>{busy ? 'Writing…' : 'Write copy'}</Button>
          <span className="text-xs text-ink-2">Uses AI credits. Drafts only: nothing is sent.</span>
        </div>
      </form></Card>
      <Notice tone="error">{err}</Notice>
      {out ? (
        <ul className="grid gap-3 md:grid-cols-2" data-testid="writer-results">
          {out.variants.map((v, i) => (
            <li key={i} className="rounded-card bg-white p-5 shadow-card">
              <div className="mb-2 flex items-center justify-between text-xs">
                <Badge>{LANGS.find(([k]) => k === v.language)?.[1]}</Badge>
                <span className="text-ink-2">{v.characters}/1024</span>
              </div>
              <p className="whitespace-pre-wrap text-sm">{v.body}</p>
              {v.variableExamples?.length ? <p className="mt-2 text-xs text-ink-2">Samples: {v.variableExamples.map((x, n) => `{{${n + 1}}} = ${x}`).join(', ')}</p> : null}
              <div className="mt-2 space-y-0.5 text-xs">
                {v.compliance.ok ? <p className="flex items-center gap-1 text-sage-ink"><CheckCircle2 className="h-3 w-3" aria-hidden="true" />Looks template-ready{v.optOutAdded ? ' (opt-out line added)' : ''}</p> : null}
                {[...v.compliance.errors.map((t) => [t, true]), ...v.compliance.warnings.map((t) => [t, false])].map(([t, e], n) => <p key={n} className={`flex items-start gap-1 ${e ? 'text-rose-ink' : 'text-sand-ink'}`}><AlertTriangle className="mt-0.5 h-3 w-3 shrink-0" aria-hidden="true" />{t}</p>)}
              </div>
              <Button variant="ghost" size="sm" rounded="pill" className="mt-2" onClick={() => navigator.clipboard?.writeText(v.body)}><Copy className="mr-1.5 h-3 w-3" aria-hidden="true" />Copy</Button>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  )
}

function SendTime() {
  const [ids, setIds] = useState('')
  const [r, setR] = useState(null)
  const [err, setErr] = useState('')
  async function run(e) {
    e.preventDefault()
    setErr(''); setR(null)
    const contactIds = ids.split(/[\s,]+/).map(Number).filter((n) => n > 0)
    try { setR(await aiFeaturesApi.sendTime({ contactIds, timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone })) } catch (x) { setErr(x?.message || 'Could not compute.') }
  }
  return (
    <Card title="Best time to send"><form onSubmit={run} className="space-y-3">
      <p className="flex items-center gap-2 text-sm text-ink-2"><Clock className="h-4 w-4" aria-hidden="true" />From when people reply and read. Leave contact ids empty to use your whole inbox. No AI credits used.</p>
      <div className="flex gap-2"><Input containerClassName="flex-1" aria-label="Contact ids" value={ids} onChange={(e) => setIds(e.target.value)} placeholder="Contact ids, comma separated (optional)" /><Button type="submit" variant="secondary" rounded="pill">Check</Button></div>
      <Notice tone="error">{err}</Notice>
      {r ? (
        <div className="text-sm" data-testid="send-time">
          <p><strong>{r.windows[0]?.label}</strong> ({r.timeZone}){r.bestDay ? `, busiest on ${r.bestDay}` : ''} · next at {new Date(r.nextAt).toLocaleString()}</p>
          <p className="mt-0.5 text-xs text-ink-2">Based on {r.basis === 'default' ? 'a default (no history yet)' : `${r.samples} signals from ${r.basis === 'org' ? 'your whole inbox' : r.basis}`} · confidence {r.confidence}{r.windows.length > 1 ? ` · also ${r.windows.slice(1).map((w) => w.label).join(', ')}` : ''}</p>
        </div>
      ) : null}
    </form></Card>
  )
}

export default function WriterPage() {
  const { role } = useConnectRole()
  if (role && !connectCan(role, 'campaigns')) return <AccessNote title="Campaign writer">Managers and above can use the campaign writer.</AccessNote>
  return (
    <Page breadcrumb={[{ label: 'Marketing' }, { label: 'Campaign writer' }]} title="Campaign writer" subtitle="Draft WhatsApp copy in English, Hindi or Hinglish, checked against template rules.">
      <PlanGate feature="connect.ai"><Writer /></PlanGate>
      <SendTime />
    </Page>
  )
}
