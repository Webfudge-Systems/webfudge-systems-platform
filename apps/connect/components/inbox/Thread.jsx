'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import { Button, Input } from '@webfudge/ui'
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
    <section aria-label="Conversation" className="flex h-full min-h-0 flex-col bg-canvas">
      <header className="flex items-center gap-2 border-b border-line bg-white px-3 py-2.5">
        <Button onClick={onBack} aria-label="Back to conversations" variant="ghost" rounded="pill" size="sm"><ArrowLeft className="h-4 w-4" /></Button>
        <Avatar name={contactName(conv.contact)} />
        <div className="min-w-0 flex-1">
          <h2 className="truncate text-sm font-semibold">{contactName(conv.contact)}</h2>
          <p className="flex flex-wrap items-center gap-1.5 text-xs text-ink-2"><ChannelBadge type={conv.channel?.type} /><Chip>{conv.status}</Chip><SlaBadge conv={conv} now={now} long /><SentimentBadge s={conv.sentiment} /></p>
        </div>
        <div className="relative">
          <Button onClick={() => setAssignOpen(!assignOpen)} aria-haspopup="listbox" aria-expanded={assignOpen} variant="secondary" rounded="pill" size="sm">
            <UserPlus className="h-3.5 w-3.5" aria-hidden="true" /><span className="max-w-[7rem] truncate">{conv.assignee ? personName(conv.assignee) : 'Assign'}</span>
          </Button>
          {assignOpen ? (
            <ul role="listbox" aria-label="Assign to" className="absolute right-0 z-20 mt-1 max-h-64 w-56 overflow-y-auto rounded-ctl border border-line bg-white py-1 shadow-card">
              <li><button role="option" aria-selected={!conv.assignee} onClick={() => onAssign(null)} className="w-full px-3 py-1.5 text-left text-sm hover:bg-canvas">Unassigned</button></li>
              {agents.map((a) => <li key={a.id}><button role="option" aria-selected={conv.assignee?.id === a.id} onClick={() => onAssign(a.id)} className={`w-full px-3 py-1.5 text-left text-sm hover:bg-canvas ${conv.assignee?.id === a.id ? 'font-semibold' : ''}`}>{personName(a)}{a.id === me.id ? ' (you)' : ''}</button></li>)}
            </ul>
          ) : null}
        </div>
        <Button onClick={() => onStatus(resolved ? 'open' : 'resolved')} rounded="pill" size="sm">
          {resolved ? <><RotateCcw className="h-3.5 w-3.5" />Reopen</> : <><Check className="h-3.5 w-3.5" />Resolve</>}
        </Button>
        <Button onClick={onInfo} aria-label="Contact details" variant="ghost" rounded="pill" size="sm"><Info className="h-4 w-4" /></Button>
      </header>
      <AdSource ctwa={conv.ctwa} compact />

      <div className="min-h-0 flex-1 space-y-2 overflow-y-auto px-3 py-4" data-testid="thread">
        {hasMore ? <Button onClick={onMore} variant="ghost" rounded="pill" size="sm">Load earlier messages</Button> : null}
        {timeline.map((t) => t.kind === 'message' ? <MessageBubble key={`m${t.m.id}`} m={t.m} /> : (
          <div key={`n${t.n.id}`} className="mx-auto max-w-[90%] rounded-ctl border border-sand-soft bg-sand-soft px-3 py-2 text-sm text-sand-ink">
            <p className="mb-0.5 flex items-center gap-1 text-[11px] font-medium"><StickyNote className="h-3 w-3" aria-hidden="true" />Internal note · {t.n.author ? personName(t.n.author) : 'AI agent'}</p>
            <NoteText text={t.n.body} />
          </div>
        ))}
        <div ref={endRef} />
      </div>

      <div className="border-t border-line bg-white p-3">
        <div aria-live="polite" className="mb-1.5 min-h-[1rem] text-xs">
          {typing.length ? <span className="font-medium text-sand-ink">{typing.map((u) => u.name).join(', ')} {typing.length > 1 ? 'are' : 'is'} typing a reply… don’t double-send.</span>
            : viewing.length ? <span className="text-ink-2">{viewing.map((u) => u.name).join(', ')} {viewing.length > 1 ? 'are' : 'is'} also viewing this conversation.</span> : null}
          {!typing.length && otherOwner && mode === 'reply' ? <span className="text-ink-2"> Assigned to {personName(conv.assignee)}.</span> : null}
        </div>
        <AiBar conv={conv} count={messages.length} onUse={(t) => { setMode('reply'); setText(t); composerRef.current?.focus() }} />
        <MetaWindowNotice conv={conv} refreshKey={messages.length} />
        {!windowClosed ? <CommerceBar conv={conv} refreshKey={messages.length} /> : null}
        {error ? <p role="alert" className="mb-1.5 rounded-ctl bg-rose-soft px-3 py-1.5 text-xs text-rose-ink">{error}</p> : null}
        <div className="mb-1.5 flex gap-1" role="tablist" aria-label="Composer mode">
          {[['reply', 'Reply'], ['note', 'Internal note']].map(([k, l]) => (
            <button key={k} role="tab" aria-selected={mode === k} onClick={() => { setMode(k); composerRef.current?.focus() }} className={`rounded-ctl px-2.5 py-1 text-xs font-medium ${mode === k ? (k === 'note' ? 'bg-sand-soft text-sand-ink' : 'bg-sage text-sage-ink') : 'text-ink-2 hover:bg-canvas'}`}>{l}</button>
          ))}
        </div>
        {windowClosed && mode === 'reply' ? (
          <div className="mb-1.5 space-y-2 rounded-ctl border border-sand-soft bg-sand-soft p-3 text-xs text-sand-ink" data-testid="template-required">
            <p>{conv.serviceWindow.notice || 'The 24-hour WhatsApp window is closed. Only an approved template can be sent until the customer replies.'}</p>
            <TemplatePicker conv={conv} />
            <details><summary className="cursor-pointer">Send by raw template id</summary><div className="mt-2 flex flex-wrap gap-2">
              <Input aria-label="Template id" value={tpl.id} onChange={(e) => setTpl({ ...tpl, id: e.target.value })} placeholder="Template id" containerClassName="flex-1" />
              <Input aria-label="Template name" value={tpl.name} onChange={(e) => setTpl({ ...tpl, name: e.target.value })} placeholder="Name (optional)" containerClassName="flex-1" />
              <Input aria-label="Template variables" value={tpl.params} onChange={(e) => setTpl({ ...tpl, params: e.target.value })} placeholder="Variables, comma separated" />
              <Button onClick={submitTemplate} disabled={busy || !tpl.id.trim()} rounded="pill" size="sm">Send template</Button>
            </div></details>
          </div>
        ) : null}
        <div className="relative">
          {popup ? (
            <ul role="listbox" aria-label={popup === 'canned' ? 'Canned replies' : 'Mention someone'} className="absolute bottom-full left-0 z-20 mb-1 max-h-56 w-full overflow-y-auto rounded-ctl border border-line bg-white py-1 shadow-card">
              {(popup === 'canned' ? cannedHits : mentionHits).map((x, i) => (
                <li key={x.id}><button role="option" aria-selected={i === pick} onMouseDown={(e) => { e.preventDefault(); popup === 'canned' ? chooseCanned(x) : chooseMention(x) }} className={`block w-full px-3 py-1.5 text-left text-sm ${i === pick ? 'bg-sage' : ''}`}>
                  {popup === 'canned' ? <><span className="font-medium">/{x.shortcut}</span> <span className="text-ink-2">{x.body.slice(0, 60)}</span></> : personName(x)}
                </button></li>
              ))}
            </ul>
          ) : null}
          <div className="flex items-end gap-2">
            <textarea ref={composerRef} rows={2} value={text} onChange={onChange} onKeyDown={onKey} disabled={(resolved || windowClosed) && mode === 'reply'}
              aria-label={mode === 'note' ? 'Internal note' : 'Reply'}
              placeholder={windowClosed && mode === 'reply' ? 'Window closed: send a template above' : resolved && mode === 'reply' ? 'Reopen to reply' : mode === 'note' ? 'Write a note. @ to mention a teammate' : 'Reply. / for canned replies, Enter to send'}
              className={`min-h-[2.75rem] flex-1 resize-none rounded-ctl border px-3.5 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-accent/25 ${mode === 'note' ? 'border-sand-ink/30 bg-sand-soft/50' : 'border-line bg-white'}`} />
            <Button onClick={submit} disabled={busy || !text.trim()} aria-label={mode === 'note' ? 'Add note' : 'Send reply'} rounded="pill"><Send className="h-4 w-4" /></Button>
          </div>
        </div>
        <p className="mt-1 hidden text-[11px] text-ink-3 sm:block">j/k move · e resolve · a assign · / canned · WhatsApp replies are sent through the connected provider</p>
      </div>
    </section>
  )
}
