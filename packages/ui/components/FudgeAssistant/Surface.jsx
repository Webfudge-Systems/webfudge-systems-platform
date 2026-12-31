'use client'

import { Spinner } from '../../feedback'
import { useEffect, useRef, useState } from 'react'
import { ArrowUp, ArrowUpRight, ChevronLeft, History, PenSquare, Sparkles, Trash2, X } from 'lucide-react'
import { useAuth } from '@webfudge/auth'
import { Button } from '../Button'
import { Badge } from '../Badge'
import { EmptyState } from '../EmptyState'
import { Textarea } from '../Textarea'
import { ConfirmCard, proposalState } from './ConfirmCard'
import { NexaOrb } from './NexaOrb'
import { confirmService } from './assistantApi'
import { upgradeHref } from '../PlanGate'
import { Markdown } from './Markdown'
import { ASSISTANT_NAME, sourceLabels } from './config'
import { usageSummary } from './useAssistantChat'

const when = (value) => {
  try {
    return new Date(value).toLocaleString(undefined, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })
  } catch {
    return ''
  }
}

const greeting = () => {
  const h = new Date().getHours()
  return h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening'
}

function Bubble({ message, presence, onCardState }) {
  if (message.role === 'user') {
    return (
      <div className="flex justify-end">
        <div className="max-w-[85%] whitespace-pre-wrap break-words rounded-card bg-canvas-2 px-3.5 py-2 text-sm text-ink">{message.content}</div>
      </div>
    )
  }
  const used = sourceLabels(message.sources)
  return (
    <div className="max-w-full">
      <Markdown text={message.content} />
      {presence}
      {(message.proposals || []).map((p) => (
        <ConfirmCard key={p.proposalId} className="mt-2" proposal={p} service={confirmService} onStateChange={(s) => onCardState(p.proposalId, s)} />
      ))}
      {used.length > 0 && (
        <div className="mt-1.5 flex flex-wrap items-center gap-1.5 text-xs text-ink-3">
          Looked at
          {used.map((label) => (
            <Badge key={label} variant="default" size="sm">{label}</Badge>
          ))}
        </div>
      )}
    </div>
  )
}

const PRESENCE_TEXT = { thinking: 'Thinking', working: 'Working on it', success: 'Done', stuck: 'Waiting for you', idle: '' }

/** The orb in the conversation, with a word on what it is doing. */
function Presence({ state, memory }) {
  return (
    <div className="flex items-center gap-5 py-4 pl-3" role="status" aria-live="polite">
      <NexaOrb state={state} size="md" memory={memory} />
      <span className="text-sm text-ink-2">{PRESENCE_TEXT[state]}</span>
    </div>
  )
}

/** What the assistant is doing right now, for the orb. */
function usePresence(chat) {
  const [cards, setCards] = useState({})
  const [done, setDone] = useState(false)
  const wasSending = useRef(false)

  useEffect(() => {
    if (wasSending.current && !chat.sending && chat.messages[chat.messages.length - 1]?.role === 'assistant') setDone(true)
    wasSending.current = chat.sending
  }, [chat.sending, chat.messages])
  useEffect(() => {
    if (!done) return undefined
    const id = setTimeout(() => setDone(false), 4000)
    return () => clearTimeout(id)
  }, [done])

  const states = chat.messages.flatMap((m) => (m.proposals || []).map((p) => cards[p.proposalId] || proposalState(p)))
  const running = states.some((s) => s === 'confirming' || s === 'cancelling' || s === 'undoing')
  const state = chat.sending ? 'thinking' : running ? 'working' : states.includes('ready') ? 'stuck' : done ? 'success' : 'idle'
  const onCardState = (id, next) => {
    setCards((c) => ({ ...c, [id]: next }))
    if (next === 'done') setDone(true)
  }
  return { state, onCardState }
}

function Composer({ chat, big }) {
  const { input, setInput, send, sending, blocked } = chat
  const disabled = sending || Boolean(blocked)
  const rows = Math.min(8, Math.max(big ? 2 : 1, input.split('\n').length))
  return (
    <div className={`rounded-card border border-line bg-white p-2 shadow-card transition-shadow focus-within:border-accent/50 focus-within:ring-4 focus-within:ring-accent/10 ${big ? '' : 'flex items-end gap-2'}`}>
      <Textarea
        rows={rows}
        resize="none"
        className="!border-0 !bg-transparent !px-2 !ring-0"
        value={input}
        maxLength={2000}
        placeholder={big ? `Ask ${ASSISTANT_NAME} anything about your work…` : `Ask ${ASSISTANT_NAME}…`}
        disabled={disabled}
        onChange={(e) => setInput(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && !e.shiftKey) {
            e.preventDefault()
            send()
          }
        }}
        aria-label={`Message ${ASSISTANT_NAME}`}
      />
      <div className={big ? 'flex items-center justify-between gap-2 pl-2' : 'shrink-0'}>
        {big && <span className="invisible truncate text-xs text-ink-3 sm:visible">Enter to send, Shift + Enter for a new line</span>}
        <Button onClick={() => send()} disabled={disabled || !input.trim()} rounded="pill" aria-label="Send" className="!w-10 shrink-0 !px-0">
          <ArrowUp className="h-4 w-4" />
        </Button>
      </div>
    </div>
  )
}

function Suggestions({ chat, cards }) {
  if (!chat.suggestions.length) return null
  return (
    <div className={cards ? 'mt-4 grid gap-3 sm:grid-cols-3' : 'mt-4 flex flex-col gap-2'}>
      {chat.suggestions.map((s) => (
        <button
          key={s}
          type="button"
          onClick={() => chat.send(s)}
          disabled={chat.sending || Boolean(chat.blocked)}
          className={`group rounded-card border border-line bg-white text-left text-sm text-ink transition hover:border-accent/40 hover:shadow-card disabled:opacity-50 ${cards ? 'flex items-end justify-between gap-3 p-3.5 sm:min-h-[104px] sm:flex-col sm:items-stretch sm:p-4' : 'px-3.5 py-2.5'}`}
        >
          {cards && <ArrowUpRight aria-hidden="true" className="order-last h-4 w-4 shrink-0 self-end text-ink-3 transition-colors group-hover:text-accent sm:order-none" />}
          {s}
        </button>
      ))}
    </div>
  )
}

function HistoryList({ chat, onPick }) {
  const [confirmAll, setConfirmAll] = useState(false)
  const { history } = chat
  return (
    <div className="flex-1 overflow-y-auto px-4 py-3">
      {history === null ? (
        <Spinner className="mx-auto mt-8 h-5 w-5 text-ink-3" />
      ) : history.length === 0 ? (
        <p className="mt-8 text-center text-sm text-ink-2">No saved chats.</p>
      ) : (
        <>
          <ul className="space-y-1">
            {history.map((c) => (
              <li key={c.id} className="flex items-center gap-2 rounded-ctl px-2 py-2 hover:bg-canvas">
                <button type="button" onClick={() => onPick(c.id)} className="min-w-0 flex-1 text-left">
                  <span className="block truncate text-sm text-ink">{c.title || 'Chat'}</span>
                  <span className="block text-xs text-ink-3">{when(c.lastMessageAt)}</span>
                </button>
                <Button variant="ghost" size="sm" onClick={() => chat.remove(c.id)} aria-label={`Delete ${c.title || 'chat'}`}><Trash2 className="h-4 w-4" /></Button>
              </li>
            ))}
          </ul>
          <div className="mt-4 border-t border-line pt-3">
            {confirmAll ? (
              <div className="flex items-center gap-2">
                <span className="flex-1 text-sm text-ink-2">Delete all chats? This cannot be undone.</span>
                <Button variant="danger" size="sm" onClick={() => { chat.removeAll(); setConfirmAll(false) }}>Delete all</Button>
                <Button variant="ghost" size="sm" onClick={() => setConfirmAll(false)}>Cancel</Button>
              </div>
            ) : (
              <Button variant="ghost" size="sm" onClick={() => setConfirmAll(true)}>Delete all chats</Button>
            )}
          </div>
        </>
      )}
      <p className="mt-4 text-xs text-ink-3">Chats are saved until you delete them.</p>
    </div>
  )
}

/**
 * The whole chat: header, messages, composer, usage line. `variant` is "panel" (side panel, every
 * page) or "page" (full-page AI view on the home pages). Same chat, same history, either way.
 */
export function AssistantSurface({ chat, variant = 'panel', app = 'crm', hasAllowance = true, onClose }) {
  const isPage = variant === 'page'
  const { user } = useAuth()
  const [view, setView] = useState('chat')
  const endRef = useRef(null)
  const usage = usageSummary(chat.meter)
  const firstName = user?.firstName || user?.attributes?.firstName || ''
  const presence = usePresence(chat)
  const orbMemory = useRef(null)
  const welcome = isPage && view === 'chat' && hasAllowance && chat.messages.length === 0 && !chat.restoring
  const lastIsReply = !chat.sending && chat.messages[chat.messages.length - 1]?.role === 'assistant'

  useEffect(() => {
    endRef.current?.scrollIntoView({ block: 'end' })
  }, [chat.messages, chat.sending, view])

  const showHistory = async () => {
    setView('history')
    if (chat.history === null) chat.loadHistory()
  }
  const pick = async (id) => {
    if (await chat.open(id)) setView('chat')
  }
  const startNew = () => {
    chat.newChat()
    setView('chat')
  }

  const header = (
    <div className={`flex shrink-0 items-center gap-2.5 px-4 py-3 ${welcome ? '' : 'border-b border-line'}`}>
      {view === 'history' ? (
        <Button variant="ghost" size="sm" onClick={() => setView('chat')} aria-label="Back to chat"><ChevronLeft className="h-4 w-4" /></Button>
      ) : (
        <NexaOrb size="sm" animate={false} />
      )}
      <h2 className="flex-1 text-sm font-semibold text-ink">{view === 'history' ? 'Past chats' : ASSISTANT_NAME}</h2>
      {view === 'chat' && hasAllowance && (
        <>
          <Button variant="ghost" size="sm" onClick={startNew} aria-label="New chat" title="New chat"><PenSquare className="h-4 w-4" /></Button>
          <Button variant="ghost" size="sm" onClick={showHistory} aria-label="Past chats" title="Past chats"><History className="h-4 w-4" /></Button>
        </>
      )}
      {onClose && <Button variant="ghost" size="sm" onClick={onClose} aria-label="Close"><X className="h-4 w-4" /></Button>}
    </div>
  )

  const footer = (
    <div className="shrink-0 border-t border-line px-4 py-3">
      {chat.notice && <p className="mb-2 text-sm text-rose-ink">{chat.notice}</p>}
      {chat.blocked ? (
        <div className="rounded-card border border-line bg-canvas p-3 text-sm text-ink-2">
          <p>{chat.blocked.message}</p>
          {chat.blocked.upgrade && <Button as="a" href={upgradeHref(app)} size="sm" className="mt-2">Upgrade</Button>}
        </div>
      ) : (
        <Composer chat={chat} />
      )}
      {usage && !chat.blocked && <p className={`mt-2 text-xs ${usage.high ? 'text-rose-ink' : 'text-ink-3'}`}>{usage.text}</p>}
    </div>
  )

  let body
  if (!hasAllowance) {
    body = (
      <div className="flex flex-1 items-center justify-center">
        <EmptyState
          icon={Sparkles}
          title={`${ASSISTANT_NAME} is not in your plan yet`}
          description="Ask questions about your leads, projects and invoices in plain words. Upgrade to a paid plan to turn it on."
          action={<Button as="a" href={upgradeHref(app)}>See plans</Button>}
        />
      </div>
    )
  } else if (view === 'history') {
    body = <HistoryList chat={chat} onPick={pick} />
  } else if (welcome) {
    // New chat: the orb, a greeting, the composer, then ideas underneath.
    body = (
      <div className="flex flex-1 flex-col overflow-y-auto px-4 pb-8 sm:px-8">
        <div className="m-auto w-full max-w-2xl">
          <div className="mb-6 flex flex-col items-center pt-8 text-center sm:mb-8">
            <NexaOrb size="lg" state={chat.sending ? 'thinking' : 'idle'} memory={orbMemory} />
            <h1 className="mt-8 text-2xl font-semibold sm:text-3xl tracking-tight text-ink">
              <span className="block text-accent">{greeting()}{firstName ? `, ${firstName}` : ''}</span>
              How can I help you today?
            </h1>
          </div>
          {chat.blocked ? <div className="rounded-card border border-line bg-canvas p-3 text-sm text-ink-2">{chat.blocked.message}</div> : <Composer chat={chat} big />}
          {chat.notice && <p className="mt-2 text-sm text-rose-ink">{chat.notice}</p>}
          <Suggestions chat={chat} cards />
          {usage && <p className={`mt-6 text-center text-xs ${usage.high ? 'text-rose-ink' : 'text-ink-3'}`}>{usage.text}</p>}
        </div>
      </div>
    )
    return <div className="flex h-full min-h-0 flex-col">{header}{body}</div>
  } else {
    body = (
      <div className="flex-1 overflow-y-auto px-4 py-4">
        <div className={`space-y-4 ${isPage ? 'mx-auto max-w-3xl' : ''}`}>
          {chat.restoring && chat.messages.length === 0 ? (
            <Spinner className="mx-auto mt-8 h-5 w-5 text-ink-3" />
          ) : chat.messages.length === 0 ? (
            <div className="pt-6">
              <h3 className="text-base font-semibold text-ink">{greeting()}{firstName ? `, ${firstName}` : ''}</h3>
              <p className="mt-1 text-sm text-ink-2">I'm {ASSISTANT_NAME}. I can look things up, add and change records, and build automations. You confirm every change, and I only see what your role allows.</p>
              <Suggestions chat={chat} />
              <p className="mt-4 text-xs text-ink-3">Chats are saved until you delete them.</p>
            </div>
          ) : (
            chat.messages.map((m, i) => (
              <Bubble
                key={i}
                message={m}
                onCardState={presence.onCardState}
                presence={lastIsReply && i === chat.messages.length - 1 ? <Presence state={presence.state} memory={orbMemory} /> : null}
              />
            ))
          )}
          {chat.messages.length > 0 && !lastIsReply && <Presence state={presence.state} memory={orbMemory} />}
          <div ref={endRef} />
        </div>
      </div>
    )
  }

  return (
    <div className="flex h-full min-h-0 flex-col">
      {header}
      {body}
      {hasAllowance && view === 'chat' && (isPage ? <div className="shrink-0"><div className="mx-auto max-w-3xl">{footer}</div></div> : footer)}
    </div>
  )
}
