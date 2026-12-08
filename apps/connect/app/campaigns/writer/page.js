'use client'

import { useState } from 'react'
import { AlertTriangle, CheckCircle2, Clock, Copy, PenLine } from 'lucide-react'
import { PlanGate } from '@webfudge/ui'
import { aiFeaturesApi } from '../../../lib/aiFeaturesApi'
import { connectCan } from '../../../lib/roles'
import { useConnectRole } from '../../../lib/useConnectRole'

const card = 'rounded-xl border border-gray-200 bg-white p-5 dark:border-neutral-800 dark:bg-neutral-900'
const input = 'w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm dark:border-neutral-700 dark:bg-neutral-950'
const btn = 'rounded-lg px-3 py-2 text-sm font-medium disabled:opacity-50'
const LANGS = [['en', 'English'], ['hi', 'हिन्दी'], ['hinglish', 'Hinglish']]
const Field = ({ label, children }) => <label className="block"><span className="mb-1 block text-sm font-medium">{label}</span>{children}</label>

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
      <form onSubmit={run} className={`${card} space-y-3`}>
        <Field label="Goal"><textarea required rows={2} className={input} value={f.goal} onChange={set('goal')} placeholder="Announce our Diwali sale with free delivery above ₹999" /></Field>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Audience"><input className={input} value={f.audience} onChange={set('audience')} placeholder="Repeat customers in Pune" /></Field>
          <Field label="Tone"><input className={input} value={f.tone} onChange={set('tone')} /></Field>
          <Field label="Offer or details (only facts you want used)"><input className={input} value={f.offer} onChange={set('offer')} /></Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Category"><select className={input} value={f.category} onChange={set('category')}><option value="marketing">Marketing</option><option value="utility">Utility</option></select></Field>
            <Field label="Variants per language"><select className={input} value={f.count} onChange={set('count')}>{[1, 2, 3].map((n) => <option key={n}>{n}</option>)}</select></Field>
          </div>
        </div>
        <fieldset className="flex flex-wrap gap-3"><legend className="mb-1 text-sm font-medium">Languages</legend>
          {LANGS.map(([k, l]) => <label key={k} className="flex items-center gap-1.5 text-sm"><input type="checkbox" checked={f.languages.includes(k)} onChange={() => toggle(k)} />{l}</label>)}
        </fieldset>
        <div className="flex items-center gap-3">
          <button disabled={busy || !f.goal.trim() || !f.languages.length} className={`${btn} bg-emerald-600 text-white hover:bg-emerald-700`}>{busy ? 'Writing…' : 'Write copy'}</button>
          <span className="text-xs text-gray-500">Uses AI credits. Drafts only: nothing is sent.</span>
        </div>
      </form>
      {err ? <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700 dark:bg-red-950 dark:text-red-300">{err}</p> : null}
      {out ? (
        <ul className="grid gap-3 md:grid-cols-2" data-testid="writer-results">
          {out.variants.map((v, i) => (
            <li key={i} className={card}>
              <div className="mb-2 flex items-center justify-between text-xs">
                <span className="rounded-full bg-gray-100 px-2 py-0.5 font-medium dark:bg-neutral-800">{LANGS.find(([k]) => k === v.language)?.[1]}</span>
                <span className="text-gray-500">{v.characters}/1024</span>
              </div>
              <p className="whitespace-pre-wrap text-sm">{v.body}</p>
              {v.variableExamples?.length ? <p className="mt-2 text-xs text-gray-500">Samples: {v.variableExamples.map((x, n) => `{{${n + 1}}} = ${x}`).join(', ')}</p> : null}
              <div className="mt-2 space-y-0.5 text-xs">
                {v.compliance.ok ? <p className="flex items-center gap-1 text-emerald-700 dark:text-emerald-400"><CheckCircle2 className="h-3 w-3" aria-hidden="true" />Looks template-ready{v.optOutAdded ? ' (opt-out line added)' : ''}</p> : null}
                {[...v.compliance.errors.map((t) => [t, true]), ...v.compliance.warnings.map((t) => [t, false])].map(([t, e], n) => <p key={n} className={`flex items-start gap-1 ${e ? 'text-red-600' : 'text-amber-700 dark:text-amber-400'}`}><AlertTriangle className="mt-0.5 h-3 w-3 shrink-0" aria-hidden="true" />{t}</p>)}
              </div>
              <button onClick={() => navigator.clipboard?.writeText(v.body)} className="mt-2 flex items-center gap-1 text-xs text-emerald-700 hover:underline dark:text-emerald-400"><Copy className="h-3 w-3" aria-hidden="true" />Copy</button>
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
    <form onSubmit={run} className={`${card} space-y-3`}>
      <h2 className="flex items-center gap-2 text-base font-semibold"><Clock className="h-4 w-4" aria-hidden="true" />Best time to send</h2>
      <p className="text-sm text-gray-600 dark:text-neutral-400">From when people reply and read. Leave contact ids empty to use your whole inbox. No AI credits used.</p>
      <div className="flex gap-2"><input aria-label="Contact ids" className={input} value={ids} onChange={(e) => setIds(e.target.value)} placeholder="Contact ids, comma separated (optional)" /><button className={`${btn} border border-gray-300 hover:bg-gray-50 dark:border-neutral-700 dark:hover:bg-neutral-800`}>Check</button></div>
      {err ? <p role="alert" className="text-sm text-red-600">{err}</p> : null}
      {r ? (
        <div className="text-sm" data-testid="send-time">
          <p><strong>{r.windows[0]?.label}</strong> ({r.timeZone}){r.bestDay ? `, busiest on ${r.bestDay}` : ''} · next at {new Date(r.nextAt).toLocaleString()}</p>
          <p className="mt-0.5 text-xs text-gray-500">Based on {r.basis === 'default' ? 'a default (no history yet)' : `${r.samples} signals from ${r.basis === 'org' ? 'your whole inbox' : r.basis}`} · confidence {r.confidence}{r.windows.length > 1 ? ` · also ${r.windows.slice(1).map((w) => w.label).join(', ')}` : ''}</p>
        </div>
      ) : null}
    </form>
  )
}

export default function WriterPage() {
  const { role } = useConnectRole()
  if (role && !connectCan(role, 'campaigns')) return <p className="p-8 text-sm text-gray-600 dark:text-neutral-400">Managers and above can use the campaign writer.</p>
  return (
    <div className="mx-auto max-w-4xl space-y-5 p-4 sm:p-8">
      <header>
        <h1 className="flex items-center gap-2 text-xl font-semibold"><PenLine className="h-5 w-5" aria-hidden="true" />Campaign writer</h1>
        <p className="mt-1 text-sm text-gray-600 dark:text-neutral-400">Draft WhatsApp message copy in English, Hindi or Hinglish, checked against template rules. Broadcasts (C8) will use this and the send-time suggestion.</p>
      </header>
      <PlanGate feature="connect.ai"><Writer /></PlanGate>
      <SendTime />
    </div>
  )
}
