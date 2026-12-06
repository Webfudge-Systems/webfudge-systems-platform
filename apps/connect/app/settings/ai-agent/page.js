'use client'

import { useCallback, useEffect, useState } from 'react'
import { Bot, FileText, Globe, HelpCircle, Package, RefreshCw, Trash2, Upload } from 'lucide-react'
import { PlanGate } from '@webfudge/ui'
import { aiAgentApi } from '../../../lib/aiAgentApi'
import { connectCan } from '../../../lib/roles'
import { useConnectRole } from '../../../lib/useConnectRole'

const card = 'rounded-xl border border-gray-200 bg-white p-5 dark:border-neutral-800 dark:bg-neutral-900'
const input = 'w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm dark:border-neutral-700 dark:bg-neutral-950'
const btn = 'rounded-lg px-3 py-2 text-sm font-medium disabled:opacity-50'
const primary = `${btn} bg-emerald-600 text-white hover:bg-emerald-700`
const ghost = `${btn} border border-gray-300 hover:bg-gray-50 dark:border-neutral-700 dark:hover:bg-neutral-800`
const KIND = { faq: [HelpCircle, 'FAQ'], text: [FileText, 'Text'], file: [Upload, 'File'], url: [Globe, 'Web page'], products: [Package, 'Products'] }
const REASON = {
  no_knowledge: 'Nothing in the knowledge base matches', cannot_answer: 'The knowledge base does not answer it', low_confidence: 'Confidence is below your threshold',
  max_turns: 'Turn limit reached', refused_topic: 'Refused topic', price_not_in_knowledge: 'The answer quoted a price that is not in the knowledge base',
  credits_exhausted: 'AI credits are used up', ai_error: 'The AI provider failed',
}
const Field = ({ label, hint, children }) => (
  <label className="block"><span className="mb-1 block text-sm font-medium">{label}</span>{children}{hint ? <span className="mt-1 block text-xs text-gray-500 dark:text-neutral-400">{hint}</span> : null}</label>
)
const readFile = (file) => new Promise((resolve, reject) => {
  const r = new FileReader()
  r.onload = () => resolve(String(r.result).split(',')[1] || '')
  r.onerror = reject
  r.readAsDataURL(file)
})

function Settings({ flash, run }) {
  const [s, setS] = useState(null)
  const [usage, setUsage] = useState(null)
  useEffect(() => {
    aiAgentApi.getSettings().then(setS).catch((e) => flash(e.message, true))
    aiAgentApi.usage().then(setUsage).catch(() => {})
  }, [flash])
  if (!s) return <div className={card}>Loading…</div>
  const set = (k, v) => setS({ ...s, [k]: v })
  const save = () => run(async () => { setS(await aiAgentApi.saveSettings({ ...s, refuseTopics: Array.isArray(s.refuseTopics) ? s.refuseTopics : String(s.refuseTopics) })); flash('AI agent settings saved') })
  const topics = Array.isArray(s.refuseTopics) ? s.refuseTopics.join(', ') : s.refuseTopics
  return (
    <section className={`${card} space-y-4`} aria-labelledby="ai-settings">
      <div className="flex items-start justify-between gap-3">
        <h2 id="ai-settings" className="text-base font-semibold">Agent settings</h2>
        {usage ? <p className="text-xs text-gray-500" data-testid="ai-usage">AI credits this month: {usage.used} of {usage.allowance} used · agent {usage.agent.credits} credits in {usage.agent.calls} calls · resets {usage.resetsOn}</p> : null}
      </div>
      <label className="flex items-center gap-2 text-sm font-medium"><input type="checkbox" checked={s.enabled} onChange={(e) => set('enabled', e.target.checked)} /> Turn the AI agent on for incoming chats</label>
      <div className="grid gap-4 md:grid-cols-2">
        <Field label="Mode" hint="Suggest: the draft shows in the inbox and nothing is sent. Auto: the answer is sent to the customer.">
          <select className={input} value={s.mode} onChange={(e) => set('mode', e.target.value)}><option value="suggest">Suggest (agents approve)</option><option value="auto">Auto-reply</option></select>
        </Field>
        <Field label={`Confidence threshold: ${Math.round(s.threshold * 100)}%`} hint="Below this, the agent hands the chat to a person instead of answering.">
          <input type="range" min="0.3" max="0.95" step="0.05" value={s.threshold} onChange={(e) => set('threshold', Number(e.target.value))} className="w-full" />
        </Field>
        <Field label="Business name"><input className={input} value={s.businessName} maxLength={80} onChange={(e) => set('businessName', e.target.value)} /></Field>
        <Field label="Tone"><input className={input} value={s.tone} maxLength={120} onChange={(e) => set('tone', e.target.value)} /></Field>
        <Field label="Topics to refuse" hint="Comma separated. Chats about these go to a person."><input className={input} value={topics} onChange={(e) => set('refuseTopics', e.target.value)} placeholder="politics, legal advice" /></Field>
        <Field label="Max AI replies per conversation"><input type="number" min="1" max="50" className={input} value={s.maxTurns} onChange={(e) => set('maxTurns', e.target.value)} /></Field>
        <Field label="When should it answer?">
          <select className={input} value={s.hoursBehavior} onChange={(e) => set('hoursBehavior', e.target.value)}><option value="always">Always</option><option value="outside_hours">Only outside business hours</option></select>
        </Field>
        <div className="grid grid-cols-2 gap-2">
          <Field label="Hours start"><input type="time" className={input} value={s.hours.start} onChange={(e) => set('hours', { ...s.hours, enabled: true, start: e.target.value })} /></Field>
          <Field label="Hours end"><input type="time" className={input} value={s.hours.end} onChange={(e) => set('hours', { ...s.hours, enabled: true, end: e.target.value })} /></Field>
        </div>
      </div>
      <div className="flex flex-wrap gap-x-6 gap-y-2 text-sm">
        <label className="flex items-center gap-2"><input type="checkbox" checked={s.neverQuotePrices} onChange={(e) => set('neverQuotePrices', e.target.checked)} /> Never quote prices that are not in the knowledge base</label>
        <label className="flex items-center gap-2"><input type="checkbox" checked={s.offerBooking} onChange={(e) => set('offerBooking', e.target.checked)} /> Offer my booking link when someone asks for a call</label>
        <label className="flex items-center gap-2"><input type="checkbox" checked={s.captureLeads} onChange={(e) => set('captureLeads', e.target.checked)} /> Capture name, phone, email and need into Grow</label>
      </div>
      <Field label="Handoff message (optional)" hint="Sent to the customer when a person takes over. Leave empty for the default, in English or Hindi to match the customer."><input className={input} value={s.handoffMessage} maxLength={300} onChange={(e) => set('handoffMessage', e.target.value)} /></Field>
      <button onClick={save} className={primary}>Save settings</button>
    </section>
  )
}

function Sources({ flash, run }) {
  const [rows, setRows] = useState(null)
  const [kind, setKind] = useState('faq')
  const [f, setF] = useState({ title: '', answer: '', content: '', url: '' })
  const load = useCallback(() => aiAgentApi.listSources().then(setRows).catch((e) => flash(e.message, true)), [flash])
  useEffect(() => { load() }, [load])
  const add = () => run(async () => {
    const body = kind === 'faq' ? { kind, title: f.title, answer: f.answer } : kind === 'text' ? { kind, title: f.title, content: f.content } : kind === 'url' ? { kind, url: f.url } : { kind }
    await aiAgentApi.addSource(body)
    setF({ title: '', answer: '', content: '', url: '' })
    flash('Source added and indexed')
    await load()
  })
  const upload = (e) => run(async () => {
    const file = e.target.files?.[0]
    if (!file) return
    await aiAgentApi.addSource({ kind: 'file', fileName: file.name, title: file.name, fileBase64: await readFile(file) })
    e.target.value = ''
    flash('File added and indexed')
    await load()
  })
  return (
    <section className={`${card} space-y-4`} aria-labelledby="ai-sources">
      <h2 id="ai-sources" className="text-base font-semibold">Knowledge sources</h2>
      <p className="text-xs text-gray-500">The agent answers only from these. Up to 700 KB per file (.txt, .md, .pdf). Web pages are read once; use re-sync to refresh.</p>
      <div className="flex flex-wrap gap-1" role="tablist" aria-label="Source type">
        {Object.entries(KIND).map(([k, [Icon, label]]) => (
          <button key={k} role="tab" aria-selected={kind === k} onClick={() => setKind(k)} className={`flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium ${kind === k ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300' : 'text-gray-600 hover:bg-gray-100 dark:text-neutral-300 dark:hover:bg-neutral-800'}`}><Icon className="h-3.5 w-3.5" aria-hidden="true" />{label}</button>
        ))}
      </div>
      <div className="grid gap-3">
        {kind === 'faq' ? <><Field label="Question"><input className={input} value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} /></Field><Field label="Answer"><textarea className={input} rows={3} value={f.answer} onChange={(e) => setF({ ...f, answer: e.target.value })} /></Field></> : null}
        {kind === 'text' ? <><Field label="Title"><input className={input} value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} /></Field><Field label="Text"><textarea className={input} rows={5} value={f.content} onChange={(e) => setF({ ...f, content: e.target.value })} /></Field></> : null}
        {kind === 'url' ? <Field label="Web page address" hint="One public page. Private and internal addresses are blocked."><input className={input} type="url" placeholder="https://example.com/pricing" value={f.url} onChange={(e) => setF({ ...f, url: e.target.value })} /></Field> : null}
        {kind === 'file' ? <Field label="Upload a document"><input type="file" accept=".txt,.md,.markdown,.pdf" onChange={upload} className="text-sm" /></Field> : null}
        {kind === 'products' ? <p className="text-sm text-gray-600 dark:text-neutral-300">Adds your active Grow products with prices as a knowledge source, so the agent may quote them.</p> : null}
        {kind !== 'file' ? <div><button onClick={add} className={primary}>Add source</button></div> : null}
      </div>
      {rows === null ? <p className="text-sm text-gray-500">Loading…</p> : rows.length === 0 ? <p className="text-sm text-gray-500">No sources yet. Add a few FAQs to get started.</p> : (
        <ul className="divide-y divide-gray-100 dark:divide-neutral-800" data-testid="ai-sources">
          {rows.map((r) => {
            const [Icon, label] = KIND[r.kind] || KIND.text
            return (
              <li key={r.id} className="flex items-center gap-3 py-2 text-sm">
                <Icon className="h-4 w-4 shrink-0 text-gray-500" aria-hidden="true" />
                <div className="min-w-0 flex-1"><p className="truncate font-medium">{r.title}</p><p className="text-xs text-gray-500">{label} · {r.status === 'ready' ? `${r.chunkCount} chunks` : r.status === 'failed' ? `Failed: ${r.error}` : 'Pending'}</p></div>
                {['url', 'products'].includes(r.kind) ? <button aria-label={`Re-sync ${r.title}`} onClick={() => run(async () => { await aiAgentApi.resyncSource(r.id); flash('Source refreshed'); await load() })} className={ghost}><RefreshCw className="h-3.5 w-3.5" /></button> : null}
                <button aria-label={`Delete ${r.title}`} onClick={() => run(async () => { await aiAgentApi.removeSource(r.id); await load() })} className={ghost}><Trash2 className="h-3.5 w-3.5" /></button>
              </li>
            )
          })}
        </ul>
      )}
    </section>
  )
}

function Sandbox({ flash }) {
  const [text, setText] = useState('')
  const [log, setLog] = useState([])
  const [busy, setBusy] = useState(false)
  const ask = async (e) => {
    e.preventDefault()
    const message = text.trim()
    if (!message) return
    setBusy(true)
    try {
      const r = await aiAgentApi.test(message, log.flatMap((x) => [{ role: 'user', text: x.q }, ...(x.r.answer ? [{ role: 'assistant', text: x.r.answer }] : [])]))
      setLog([...log, { q: message, r }])
      setText('')
    } catch (err) { flash(err.message, true) } finally { setBusy(false) }
  }
  return (
    <section className={`${card} space-y-3`} aria-labelledby="ai-sandbox">
      <h2 id="ai-sandbox" className="text-base font-semibold">Test chat</h2>
      <p className="text-xs text-gray-500">Nothing is sent to anyone. Credits are used. Uses the saved settings.</p>
      <ul className="space-y-3" data-testid="ai-sandbox-log">
        {log.map((x, i) => (
          <li key={i} className="space-y-1 text-sm">
            <p className="ml-auto w-fit max-w-[85%] rounded-2xl bg-gray-100 px-3 py-2 dark:bg-neutral-800">{x.q}</p>
            {x.r.wouldHandOff
              ? <p className="w-fit max-w-[85%] rounded-2xl border border-amber-300 bg-amber-50 px-3 py-2 text-amber-900 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-100">Would hand off to a person. {REASON[x.r.reason] || x.r.reason}.{x.r.rejectedAnswer ? ` (Rejected draft: ${x.r.rejectedAnswer})` : ''}</p>
              : <p className="w-fit max-w-[85%] rounded-2xl bg-emerald-50 px-3 py-2 text-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-100">{x.r.answer}</p>}
            <p className="text-[11px] text-gray-500">{x.r.sources.length ? `Sources: ${x.r.sources.map((s) => s.title).join(', ')} · ` : ''}{x.r.confidence != null ? `confidence ${Math.round(x.r.confidence * 100)}% · ` : ''}{x.r.credits} credits</p>
          </li>
        ))}
      </ul>
      <form onSubmit={ask} className="flex gap-2">
        <input className={input} value={text} onChange={(e) => setText(e.target.value)} placeholder="Ask like a customer would. English, Hindi or Hinglish." aria-label="Test message" />
        <button disabled={busy || !text.trim()} className={primary}>Ask</button>
      </form>
    </section>
  )
}

export default function AiAgentSettingsPage() {
  const { role } = useConnectRole()
  const [msg, setMsg] = useState(null)
  const [busy, setBusy] = useState(false)
  const flash = useCallback((text, error = false) => setMsg({ text, error }), [])
  const run = useCallback(async (fn) => {
    setBusy(true)
    setMsg(null)
    try { await fn() } catch (e) { flash(e.message, true) } finally { setBusy(false) }
  }, [flash])
  if (!role) return null
  if (!connectCan(role, 'settings')) return <p className="p-8 text-sm text-gray-600 dark:text-neutral-400">Only organization Admins and Owners can manage the AI agent.</p>
  return (
    <div className="mx-auto max-w-4xl space-y-5 p-4 sm:p-8" aria-busy={busy}>
      <header>
        <h1 className="flex items-center gap-2 text-xl font-semibold"><Bot className="h-5 w-5" aria-hidden="true" />AI agent</h1>
        <p className="mt-1 text-sm text-gray-600 dark:text-neutral-400">Answers customer chats from your knowledge base and hands over to your team when it is not sure.</p>
      </header>
      {msg ? <p role={msg.error ? 'alert' : 'status'} className={`rounded-lg px-3 py-2 text-sm ${msg.error ? 'bg-red-50 text-red-700 dark:bg-red-950 dark:text-red-300' : 'bg-emerald-50 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300'}`}>{msg.text}</p> : null}
      <PlanGate feature="connect.ai">
        <Settings flash={flash} run={run} />
        <Sources flash={flash} run={run} />
        <Sandbox flash={flash} />
      </PlanGate>
    </div>
  )
}
