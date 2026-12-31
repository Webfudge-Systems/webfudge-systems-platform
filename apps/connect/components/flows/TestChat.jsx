'use client'

import { useEffect, useRef, useState } from 'react'
import { RotateCcw, Send } from 'lucide-react'
import { Button, FlowPanel, InlineNotice, Input, Spinner, Switch } from '@webfudge/ui'
import { testFlow } from '../../lib/flowsApi'

/** Practice chat: runs the draft against a made-up visitor. Nothing is saved, sent or created. */
export default function TestChat({ graph, onClose }) {
  const [state, setState] = useState(null)
  const [lines, setLines] = useState([])
  const [text, setText] = useState('')
  const [open, setOpen] = useState(true)
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)
  const end = useRef(null)
  const turn = useRef(0) // a restart makes answers still on their way out of date
  useEffect(() => { end.current?.scrollIntoView?.({ block: 'nearest' }) }, [lines, busy])

  const run = async (input, from, echo, isOpen = open) => {
    const mine = ++turn.current
    setBusy(true)
    setErr('')
    if (echo) setLines((l) => [...l, { from: 'you', body: echo }])
    try {
      const r = await testFlow({ graph, state: from, input, simulate: { open: isOpen } })
      if (mine !== turn.current) return
      if (r.problems?.length) { setErr(`Fix this first: ${r.problems[0].message}`); return }
      setState(r.state)
      setLines((l) => [...l, ...r.transcript])
    } catch (e) { if (mine === turn.current) setErr(e.message) } finally { if (mine === turn.current) setBusy(false) }
  }
  const restart = (isOpen = open) => { setState(null); setLines([]); run(null, null, null, isOpen) }
  useEffect(() => { restart() /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, [])
  const done = state && ['completed', 'handoff', 'stopped', 'error'].includes(state.status)
  const send = (e) => {
    e.preventDefault()
    const t = text.trim()
    if (!t || busy || done || !state) return
    setText('')
    run({ text: t }, state, t)
  }
  const last = lines.filter((l) => l.from === 'bot').at(-1)
  const choices = !busy && state?.status === 'waiting_input' ? last?.interactive?.options : null

  return (
    <FlowPanel
      title="Test chat"
      subtitle="Practice only. Nothing is sent or saved."
      onClose={onClose}
      className="flex flex-col"
      footer={done || err ? (
        <Button variant="secondary" rounded="pill" className="w-full" onClick={() => restart()}><RotateCcw className="mr-2 h-4 w-4" />Start again</Button>
      ) : (
        <form onSubmit={send} className="flex items-center gap-2">
          <Input containerClassName="min-w-0 flex-1" aria-label="Your message" placeholder="Type as the customer" value={text} onChange={(e) => setText(e.target.value)} />
          <Button type="submit" rounded="pill" className="h-10 w-10 shrink-0 !p-0" disabled={busy || !text.trim()} aria-label="Send"><Send className="h-4 w-4" /></Button>
        </form>
      )}
    >
      <div className="mb-4 flex items-center justify-between gap-3 text-xs text-ink-2">
        <span>Pretend you are open</span>
        <Switch label="Pretend you are open" checked={open} onChange={(on) => { setOpen(on); restart(on) }} />
      </div>
      <div className="space-y-2 text-sm" aria-live="polite">
        {lines.map((l, i) => (l.from === 'system'
          ? <p key={i} className="fudge-fade py-0.5 text-center text-xs text-ink-2">{l.note}</p>
          : <p key={i} className={`fudge-rise w-fit max-w-[85%] whitespace-pre-wrap break-words rounded-card px-3.5 py-2 leading-relaxed text-ink ${l.from === 'you' ? 'ml-auto bg-accent-soft' : 'bg-canvas'}`}>{l.body}</p>))}
        {choices?.length ? (
          <div className="flex flex-wrap gap-1.5 pt-1">
            {choices.map((o) => <Button key={o.id} variant="secondary" size="sm" rounded="pill" onClick={() => run({ payload: o.id, text: o.title }, state, o.title)}>{o.title}</Button>)}
          </div>
        ) : null}
        {busy ? <Spinner /> : null}
        {done && lines.at(-1)?.from !== 'system' ? <p className="fudge-fade pt-1 text-center text-xs text-ink-2">The chat ends here.</p> : null}
        {err ? <InlineNotice tone="warning">{err}</InlineNotice> : null}
        <div ref={end} />
      </div>
    </FlowPanel>
  )
}
