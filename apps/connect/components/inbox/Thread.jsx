'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import { ArrowLeft, Check, Info, RotateCcw, Send, StickyNote, UserPlus } from 'lucide-react'
import { cannedQuery, contactName, insertMention, matchCanned, mentionQuery, personName, presenceOthers } from '../../lib/inbox'
import { inboxApi } from '../../lib/api'
import { Avatar, Chip, MessageBubble, NoteText, SentimentBadge, SlaBadge } from './bits'
import AiBar from './AiBar'
import AdSource from './AdSource'
import { ChannelBadge, MetaWindowNotice } from './ChannelBadge'
import TemplatePicker from '../templates/TemplatePicker'
import CommerceBar from '../commerce/CommerceBar' // C16

export default function Thread({ conv, messages, notes, agents, canned, me, role, presence, now, assignOpen, setAssignOpen, composerRef, onBack, onInfo, onSend, onSendTemplate, onNote, onAssign, onStatus, error, hasMore, onMore }) {
  const [mode, setMode] = useState('reply')
  const [text, setText] = useState('')
  const [pick, setPick] = useState(0)
  const [busy, setBusy] = useState(false)
  const [tpl, setTpl] = useState({ id: '', name: '', params: '' })
  const endRef = useRef(null)
  const lastTyping = useRef(0)

  const timeline = useMemo(() => [
    ...messages.map((m) => ({ kind: 'message', at: m.sentAt || m.createdAt, m })),
    ...notes.map((n) => ({ kind: 'note', at: n.createdAt, n })),
  ].sort((a, b) => new Date(a.at) - new Date(b.at)), [messages, notes])
  useEffect(() => { endRef.current?.scrollIntoView({ block: 'end' }) }, [timeline.length, conv.id])
  useEffect(() => { setText(''); setMode('reply') }, [conv.id])

  const cq = mode === 'reply' ? cannedQuery(text) : null
  const cannedHits = matchCanned(canned, cq)
  const mq = mode === 'note' ? mentionQuery(text) : null
  const mentionHits = mq === null ? [] : agents.filter((a) => a.id !== me.id && personName(a).toLowerCase().includes(mq)).slice(0, 6)
  const popup = cannedHits.length ? 'canned' : mentionHits.length ? 'mention' : null
  useEffect(() => setPick(0), [cq, mq])

  const { typing, viewing } = presenceOthers(presence, me.id)
  const resolved = conv.status === 'resolved'
  const otherOwner = conv.assignee && conv.assignee.id !== me.id
  const windowClosed = conv.serviceWindow?.required && !conv.serviceWindow.open // C5: WhatsApp 24h rule, only a template may be sent

  async function chooseCanned(r) {
    try {
      const res = await inboxApi.renderCanned(conv.id, r.body)
      setText(res.data.body)
    } catch {
      setText(r.body)
    }
    composerRef.current?.focus()
  }
  function chooseMention(u) {
    const el = composerRef.current
    const r = insertMention(text, el?.selectionStart ?? text.length, u)
    setText(r.text)
    requestAnimationFrame(() => { el?.focus(); el?.setSelectionRange(r.caret, r.caret) })
  }
  async function submit() {
    const t = text.trim()
    if (!t || busy) return
    setBusy(true)
    const ok = await (mode === 'note' ? onNote(t) : onSend(t))
    setBusy(false)
    if (ok) setText('')
  }
  async function submitTemplate() {
    if (!tpl.id.trim() || busy) return
    setBusy(true)
    const ok = await onSendTemplate({ id: tpl.id.trim(), name: tpl.name.trim() || tpl.id.trim(), category: 'utility', params: tpl.params.split(',').map((p) => p.trim()).filter(Boolean) })
    setBusy(false)
    if (ok) setTpl({ id: '', name: '', params: '' })
  }
  function onKey(e) {
    if (popup) {
      const n = popup === 'canned' ? cannedHits.length : mentionHits.length
      if (e.key === 'ArrowDown') { e.preventDefault(); setPick((p) => (p + 1) % n); return }
      if (e.key === 'ArrowUp') { e.preventDefault(); setPick((p) => (p - 1 + n) % n); return }
      if (e.key === 'Enter' || e.key === 'Tab') { e.preventDefault(); popup === 'canned' ? chooseCanned(cannedHits[pick]) : chooseMention(mentionHits[pick]); return }
      if (e.key === 'Escape') { e.preventDefault(); setText(''); return }
    }
    if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); submit() }
    if (e.key === 'Escape') composerRef.current?.blur()
  }
  function onChange(e) {
    setText(e.target.value)
    if (mode === 'reply' && Date.now() - lastTyping.current > 3000) { lastTyping.current = Date.now(); inboxApi.presence(conv.id, 'typing').catch(() => {}) }
  }

  return (
    <section aria-label="Conversation" className="flex h-full min-h-0 flex-col bg-gray-50 dark:bg-neutral-900">
      <header className="flex items-center gap-2 border-b border-gray-200 bg-white px-3 py-2.5 dark:border-neutral-800 dark:bg-neutral-950">
        <button onClick={onBack} aria-label="Back to conversations" className="rounded p-1.5 text-gray-600 hover:bg-gray-100 lg:hidden dark:text-neutral-300 dark:hover:bg-neutral-800"><ArrowLeft className="h-4 w-4" /></button>
        <Avatar name={contactName(conv.contact)} />
        <div className="min-w-0 flex-1">
          <h2 className="truncate text-sm font-semibold">{contactName(conv.contact)}</h2>
          <p className="flex flex-wrap items-center gap-1.5 text-xs text-gray-500"><ChannelBadge type={conv.channel?.type} /><Chip>{conv.status}</Chip><SlaBadge conv={conv} now={now} long /><SentimentBadge s={conv.sentiment} /></p>
        </div>
        <div className="relative">
          <button onClick={() => setAssignOpen(!assignOpen)} aria-haspopup="listbox" aria-expanded={assignOpen} className="flex items-center gap-1.5 rounded-lg border border-gray-200 px-2.5 py-1.5 text-xs font-medium hover:bg-gray-50 dark:border-neutral-700 dark:hover:bg-neutral-800">
            <UserPlus className="h-3.5 w-3.5" aria-hidden="true" /><span className="max-w-[7rem] truncate">{conv.assignee ? personName(conv.assignee) : 'Assign'}</span>
          </button>
          {assignOpen ? (
            <ul role="listbox" aria-label="Assign to" className="absolute right-0 z-20 mt-1 max-h-64 w-56 overflow-y-auto rounded-lg border border-gray-200 bg-white py-1 shadow-lg dark:border-neutral-700 dark:bg-neutral-900">
              <li><button role="option" aria-selected={!conv.assignee} onClick={() => onAssign(null)} className="w-full px-3 py-1.5 text-left text-sm hover:bg-gray-100 dark:hover:bg-neutral-800">Unassigned</button></li>
              {agents.map((a) => <li key={a.id}><button role="option" aria-selected={conv.assignee?.id === a.id} onClick={() => onAssign(a.id)} className={`w-full px-3 py-1.5 text-left text-sm hover:bg-gray-100 dark:hover:bg-neutral-800 ${conv.assignee?.id === a.id ? 'font-semibold' : ''}`}>{personName(a)}{a.id === me.id ? ' (you)' : ''}</button></li>)}
            </ul>
          ) : null}
        </div>
        <button onClick={() => onStatus(resolved ? 'open' : 'resolved')} className={`flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium ${resolved ? 'border border-gray-200 hover:bg-gray-50 dark:border-neutral-700 dark:hover:bg-neutral-800' : 'bg-emerald-600 text-white hover:bg-emerald-700'}`}>
          {resolved ? <><RotateCcw className="h-3.5 w-3.5" />Reopen</> : <><Check className="h-3.5 w-3.5" />Resolve</>}
        </button>
        <button onClick={onInfo} aria-label="Contact details" className="rounded p-1.5 text-gray-600 hover:bg-gray-100 xl:hidden dark:text-neutral-300 dark:hover:bg-neutral-800"><Info className="h-4 w-4" /></button>
      </header>
      <AdSource ctwa={conv.ctwa} compact />

      <div className="min-h-0 flex-1 space-y-2 overflow-y-auto px-3 py-4" data-testid="thread">
        {hasMore ? <button onClick={onMore} className="mx-auto block text-xs text-emerald-700 underline dark:text-emerald-400">Load earlier messages</button> : null}
        {timeline.map((t) => t.kind === 'message' ? <MessageBubble key={`m${t.m.id}`} m={t.m} /> : (
          <div key={`n${t.n.id}`} className="mx-auto max-w-[90%] rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-100">
            <p className="mb-0.5 flex items-center gap-1 text-[11px] font-medium"><StickyNote className="h-3 w-3" aria-hidden="true" />Internal note · {t.n.author ? personName(t.n.author) : 'AI agent'}</p>
            <NoteText text={t.n.body} />
          </div>
        ))}
        <div ref={endRef} />
      </div>

      <div className="border-t border-gray-200 bg-white p-3 dark:border-neutral-800 dark:bg-neutral-950">
        <div aria-live="polite" className="mb-1.5 min-h-[1rem] text-xs">
          {typing.length ? <span className="font-medium text-amber-700 dark:text-amber-400">{typing.map((u) => u.name).join(', ')} {typing.length > 1 ? 'are' : 'is'} typing a reply… don’t double-send.</span>
            : viewing.length ? <span className="text-gray-500">{viewing.map((u) => u.name).join(', ')} {viewing.length > 1 ? 'are' : 'is'} also viewing this conversation.</span> : null}
          {!typing.length && otherOwner && mode === 'reply' ? <span className="text-gray-500"> Assigned to {personName(conv.assignee)}.</span> : null}
        </div>
        <AiBar conv={conv} count={messages.length} onUse={(t) => { setMode('reply'); setText(t); composerRef.current?.focus() }} />
        <MetaWindowNotice conv={conv} refreshKey={messages.length} />
        {!windowClosed ? <CommerceBar conv={conv} refreshKey={messages.length} /> : null}
        {error ? <p role="alert" className="mb-1.5 rounded-lg bg-red-50 px-3 py-1.5 text-xs text-red-700 dark:bg-red-950 dark:text-red-300">{error}</p> : null}
        <div className="mb-1.5 flex gap-1" role="tablist" aria-label="Composer mode">
          {[['reply', 'Reply'], ['note', 'Internal note']].map(([k, l]) => (
            <button key={k} role="tab" aria-selected={mode === k} onClick={() => { setMode(k); composerRef.current?.focus() }} className={`rounded-md px-2.5 py-1 text-xs font-medium ${mode === k ? (k === 'note' ? 'bg-amber-100 text-amber-900 dark:bg-amber-950 dark:text-amber-200' : 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300') : 'text-gray-500 hover:bg-gray-100 dark:hover:bg-neutral-800'}`}>{l}</button>
          ))}
        </div>
        {windowClosed && mode === 'reply' ? (
          <div className="mb-1.5 space-y-2 rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-100" data-testid="template-required">
            <p>{conv.serviceWindow.notice || 'The 24-hour WhatsApp window is closed. Only an approved template can be sent until the customer replies.'}</p>
            <TemplatePicker conv={conv} />
            <details><summary className="cursor-pointer">Send by raw template id</summary><div className="mt-2 flex flex-wrap gap-2">
              <input aria-label="Template id" value={tpl.id} onChange={(e) => setTpl({ ...tpl, id: e.target.value })} placeholder="Template id" className="min-w-[8rem] flex-1 rounded border border-amber-300 bg-white px-2 py-1 dark:bg-neutral-900" />
              <input aria-label="Template name" value={tpl.name} onChange={(e) => setTpl({ ...tpl, name: e.target.value })} placeholder="Name (optional)" className="min-w-[8rem] flex-1 rounded border border-amber-300 bg-white px-2 py-1 dark:bg-neutral-900" />
              <input aria-label="Template variables" value={tpl.params} onChange={(e) => setTpl({ ...tpl, params: e.target.value })} placeholder="Variables, comma separated" className="min-w-[10rem] flex-[2] rounded border border-amber-300 bg-white px-2 py-1 dark:bg-neutral-900" />
              <button onClick={submitTemplate} disabled={busy || !tpl.id.trim()} className="rounded bg-emerald-600 px-3 py-1 font-medium text-white disabled:opacity-40">Send template</button>
            </div></details>
          </div>
        ) : null}
        <div className="relative">
          {popup ? (
            <ul role="listbox" aria-label={popup === 'canned' ? 'Canned replies' : 'Mention someone'} className="absolute bottom-full left-0 z-20 mb-1 max-h-56 w-full overflow-y-auto rounded-lg border border-gray-200 bg-white py-1 shadow-lg dark:border-neutral-700 dark:bg-neutral-900">
              {(popup === 'canned' ? cannedHits : mentionHits).map((x, i) => (
                <li key={x.id}><button role="option" aria-selected={i === pick} onMouseDown={(e) => { e.preventDefault(); popup === 'canned' ? chooseCanned(x) : chooseMention(x) }} className={`block w-full px-3 py-1.5 text-left text-sm ${i === pick ? 'bg-emerald-50 dark:bg-emerald-950/40' : ''}`}>
                  {popup === 'canned' ? <><span className="font-medium">/{x.shortcut}</span> <span className="text-gray-500">{x.body.slice(0, 60)}</span></> : personName(x)}
                </button></li>
              ))}
            </ul>
          ) : null}
          <div className="flex items-end gap-2">
            <textarea ref={composerRef} rows={2} value={text} onChange={onChange} onKeyDown={onKey} disabled={(resolved || windowClosed) && mode === 'reply'}
              aria-label={mode === 'note' ? 'Internal note' : 'Reply'}
              placeholder={windowClosed && mode === 'reply' ? 'Window closed: send a template above' : resolved && mode === 'reply' ? 'Reopen to reply' : mode === 'note' ? 'Write a note. @ to mention a teammate' : 'Reply. / for canned replies, Enter to send'}
              className={`min-h-[2.75rem] flex-1 resize-none rounded-lg border px-3 py-2 text-sm dark:bg-neutral-900 ${mode === 'note' ? 'border-amber-300 bg-amber-50/50 dark:border-amber-800' : 'border-gray-200 dark:border-neutral-700'}`} />
            <button onClick={submit} disabled={busy || !text.trim()} aria-label={mode === 'note' ? 'Add note' : 'Send reply'} className="rounded-lg bg-emerald-600 p-2.5 text-white hover:bg-emerald-700 disabled:opacity-40"><Send className="h-4 w-4" /></button>
          </div>
        </div>
        <p className="mt-1 hidden text-[11px] text-gray-400 sm:block">j/k move · e resolve · a assign · / canned · WhatsApp replies are sent through the connected provider</p>
      </div>
    </section>
  )
}
