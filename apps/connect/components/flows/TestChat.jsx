'use client'

import { useEffect, useRef, useState } from 'react'
import { RotateCcw, Send } from 'lucide-react'
import { testFlow } from '../../lib/flowsApi'

/** Dry-run chat: runs the draft against a simulated visitor. Nothing is saved, sent or created. */
export default function TestChat({ graph }) {
  const [state, setState] = useState(null)
  const [lines, setLines] = useState([])
  const [text, setText] = useState('')
  const [open, setOpen] = useState(true)
  const [err, setErr] = useState('')
  const [problems, setProblems] = useState([])
  const [busy, setBusy] = useState(false)
  const end = useRef(null)
  useEffect(() => { end.current?.scrollIntoView?.({ block: 'end' }) }, [lines])

  const run = async (input, st, echo) => {
    setBusy(true); setErr('')
    try {
      const r = await testFlow({ graph, state: st, input, simulate: { open } })
      if (r.problems?.length) { setProblems(r.problems); return }
      setProblems([])
      setState(r.state)
      setLines((l) => [...l, ...(echo ? [{ from: 'you', body: echo }] : []), ...r.transcript])
    } catch (e) { setErr(e.message) } finally { setBusy(false) }
  }
  const reset = () => { setState(null); setLines([]); setProblems([]); run(null, null) }
  useEffect(() => { reset() /* eslint-disable-next-line */ }, [])
  const done = state && ['completed', 'handoff', 'stopped', 'error'].includes(state.status)
  const send = (e) => { e?.preventDefault(); if (!text.trim() || busy || done) return; const t = text.trim(); setText(''); run({ text: t }, state, t) }
  const last = lines.filter((l) => l.from === 'bot').at(-1)
  const opts = state?.status === 'waiting_input' && last?.interactive?.options

  return (
    <div className="flex h-full flex-col rounded-card bg-white shadow-card" aria-label="Test chat">
      <div className="flex items-center justify-between border-b border-line px-3 py-2">
        <div><div className="text-sm font-semibold">Test chat</div><div className="text-[11px] text-ink-2">Practice run. Nothing is sent or saved.</div></div>
        <button onClick={reset} className="rounded p-1.5 text-ink-2 hover:bg-canvas" aria-label="Restart test"><RotateCcw className="h-4 w-4" /></button>
      </div>
      <label className="flex items-center gap-2 border-b border-line px-3 py-1.5 text-xs"><input type="checkbox" checked={open} onChange={(e) => setOpen(e.target.checked)} /> Pretend we are open (business hours)</label>
      <div className="flex-1 space-y-1.5 overflow-y-auto p-3 text-sm">
        {problems.length > 0 && <div className="rounded border border-rose-soft bg-rose-soft p-2 text-xs text-rose-ink">Fix these first: {problems.map((p) => p.message).join(' ')}</div>}
        {lines.map((l, i) => l.from === 'system'
          ? <div key={i} className="text-center text-[11px] italic text-ink-3">{l.note}</div>
          : <div key={i} className={`max-w-[85%] whitespace-pre-wrap break-words rounded-card px-3 py-1.5 ${l.from === 'you' ? 'ml-auto bg-accent text-white' : 'border border-line bg-canvas'}`}>{l.body}</div>)}
        {opts && (
          <div className="flex flex-wrap gap-1.5" aria-label="Quick replies">
            {opts.map((o) => <button key={o.id} disabled={busy} onClick={() => run({ payload: o.id, text: o.title }, state, o.title)} className="rounded-full border border-accent-soft px-3 py-1 text-xs text-accent hover:bg-sand-soft">{o.title}</button>)}
          </div>
        )}
        {done && <div className="text-center text-xs text-ink-2">Chat ended ({state.endedReason || state.status}).</div>}
        {err && <div className="text-xs text-rose-ink">{err}</div>}
        <div ref={end} />
      </div>
      <form onSubmit={send} className="flex gap-2 border-t border-line p-2">
        <input value={text} onChange={(e) => setText(e.target.value)} disabled={done} placeholder={done ? 'Restart to try again' : 'Type as the visitor'} className="flex-1 rounded-pill border border-line bg-white px-4 py-2 text-sm focus:border-accent/60 focus:outline-none focus:ring-2 focus:ring-accent/25" />
        <button disabled={busy || done || !text.trim()} className="rounded-full bg-accent p-2.5 text-white disabled:opacity-50" aria-label="Send"><Send className="h-4 w-4" /></button>
      </form>
    </div>
  )
}
