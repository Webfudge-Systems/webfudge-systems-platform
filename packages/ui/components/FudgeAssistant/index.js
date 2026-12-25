'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { ArrowUp, ChevronLeft, History, Loader2, Sparkles, PenSquare, Trash2, X } from 'lucide-react'
import { Button } from '../Button'
import { Badge } from '../Badge'
import { EmptyState } from '../EmptyState'
import { Textarea } from '../Textarea'
import { upgradeHref } from '../PlanGate'
import { IS_SAAS_PLATFORM } from '../SaasAccessGate'
import { assistantApi } from './assistantApi'
import { Markdown } from './Markdown'
import { ASSISTANT_NAME, sourceLabels } from './config'

export { ASSISTANT_NAME } from './config'

/**
 * Fudge AI assistant (step 1, read only): one chat for every app the organization has subscribed to.
 * Mounted once by WorkspaceLayoutContent, so every app gets it from one change. SaaS only, and only
 * when AI is switched on for the backend. Spec: docs/FUDGE_AI_ASSISTANT_SPEC.md.
 *
 *   <FudgeAssistant app="crm" />   // `app` picks the upgrade link for plans without AI credits
 *
 * The panel talks to /api/ai/assistant/* with the user's token and active organization.
 */

function meterLine(meter) {
  if (!meter) return null
  const day = Math.max(0, meter.day.messages.limit - meter.day.messages.used)
  const week = Math.max(0, meter.week.messages.limit - meter.week.messages.used)
  if (week < day) return `${week} message${week === 1 ? '' : 's'} left this week`
  return `${day} message${day === 1 ? '' : 's'} left today`
}

const when = (value) => {
  try {
    return new Date(value).toLocaleString(undefined, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })
  } catch {
    return ''
  }
}

function Bubble({ message }) {
  if (message.role === 'user') {
    return (
      <div className="flex justify-end">
        <div className="max-w-[85%] whitespace-pre-wrap break-words rounded-card bg-ink px-3.5 py-2 text-sm text-white">{message.content}</div>
      </div>
    )
  }
  const used = sourceLabels(message.sources)
  return (
    <div className="max-w-full">
      <Markdown text={message.content} />
      {used.length > 0 && (
        <div className="mt-1.5 flex flex-wrap items-center gap-1.5 text-xs text-ink-3">
          Used
          {used.map((label) => (
            <Badge key={label} variant="default" size="sm">{label}</Badge>
          ))}
        </div>
      )}
    </div>
  )
}

export function FudgeAssistant({ app = 'crm' }) {
  const [usage, setUsage] = useState(null)
  const [open, setOpen] = useState(false)
  const [view, setView] = useState('chat')
  const [messages, setMessages] = useState([])
  const [conversationId, setConversationId] = useState(null)
  const [input, setInput] = useState('')
  const [sending, setSending] = useState(false)
  const [meter, setMeter] = useState(null)
  const [blocked, setBlocked] = useState(null)
  const [notice, setNotice] = useState('')
  const [suggestions, setSuggestions] = useState([])
  const [history, setHistory] = useState(null)
  const [confirmAll, setConfirmAll] = useState(false)
  const endRef = useRef(null)
  const loadedRef = useRef(false)

  // Show the launcher only on SaaS, when signed in and the backend has AI switched on.
  useEffect(() => {
    if (!IS_SAAS_PLATFORM || typeof window === 'undefined' || !localStorage.getItem('auth-token')) return
    let cancelled = false
    assistantApi
      .usage()
      .then((u) => !cancelled && setUsage(u))
      .catch(() => !cancelled && setUsage({ enabled: false }))
    return () => {
      cancelled = true
    }
  }, [])

  const hasCredits = Boolean(usage && usage.enabled && Number(usage.allowance) > 0)

  useEffect(() => {
    if (!open || loadedRef.current || !hasCredits) return
    loadedRef.current = true
    assistantApi.meter().then(setMeter).catch(() => {})
    assistantApi.suggestions().then((s) => setSuggestions(s?.suggestions || [])).catch(() => {})
  }, [open, hasCredits])

  useEffect(() => {
    endRef.current?.scrollIntoView({ block: 'end' })
  }, [messages, sending, view])

  useEffect(() => {
    if (!open) return
    const onKey = (e) => e.key === 'Escape' && setOpen(false)
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open])

  const newChat = useCallback(() => {
    setMessages([])
    setConversationId(null)
    setNotice('')
    setView('chat')
  }, [])

  const send = useCallback(
    async (override) => {
      const text = String(override ?? input).trim()
      if (!text || sending || blocked) return
      setNotice('')
      setMessages((m) => [...m, { role: 'user', content: text }])
      setInput('')
      setSending(true)
      try {
        const r = await assistantApi.chat(text, conversationId)
        setConversationId(r.conversationId)
        setMessages((m) => [...m, { role: 'assistant', content: r.reply, sources: r.sources }])
        setMeter(r.meter)
        setHistory(null)
      } catch (err) {
        setMessages((m) => m.slice(0, -1))
        setInput(text)
        const code = err.details?.code
        if (code === 'AI_RATE_LIMITED') setBlocked({ message: err.message, resetsAt: err.details.resetsAt })
        else if (code === 'AI_CREDITS_EXHAUSTED') setBlocked({ message: err.message, upgrade: true })
        else setNotice(err.message)
      } finally {
        setSending(false)
      }
    },
    [input, sending, blocked, conversationId]
  )

  const openHistory = useCallback(async () => {
    setView('history')
    setConfirmAll(false)
    if (history) return
    try {
      setHistory(await assistantApi.conversations())
    } catch (err) {
      setHistory([])
      setNotice(err.message)
    }
  }, [history])

  const openConversation = async (id) => {
    try {
      const c = await assistantApi.conversation(id)
      setMessages(c.messages.map((m) => ({ role: m.role, content: m.content, sources: m.sources })))
      setConversationId(c.id)
      setNotice('')
      setView('chat')
    } catch (err) {
      setNotice(err.message)
    }
  }

  const removeOne = async (id) => {
    try {
      await assistantApi.remove(id)
      setHistory((h) => (h || []).filter((c) => c.id !== id))
      if (id === conversationId) newChat()
    } catch (err) {
      setNotice(err.message)
    }
  }

  const removeEverything = async () => {
    try {
      await assistantApi.removeAll()
      setHistory([])
      setConfirmAll(false)
      newChat()
      setView('history')
    } catch (err) {
      setNotice(err.message)
    }
  }

  if (!IS_SAAS_PLATFORM || !usage || !usage.enabled) return null

  const line = meterLine(meter)
  const inputDisabled = sending || Boolean(blocked)

  return (
    <>
      {!open && (
        <button
          type="button"
          onClick={() => setOpen(true)}
          aria-label={`Open ${ASSISTANT_NAME}`}
          title={ASSISTANT_NAME}
          className="fixed right-0 top-1/2 z-[150] flex -translate-y-1/2 items-center gap-1.5 rounded-l-card bg-ink px-2.5 py-3 text-white shadow-card transition-colors hover:bg-ink-2 focus:outline-none focus-visible:ring-2 focus-visible:ring-accent/40"
        >
          <Sparkles className="h-4 w-4" />
        </button>
      )}

      {open && (
        <div role="dialog" aria-label={ASSISTANT_NAME} className="fixed bottom-0 right-0 top-0 z-[210] flex w-full flex-col border-l border-line bg-white shadow-card sm:w-[420px]">
          <div className="flex shrink-0 items-center gap-2 border-b border-line px-4 py-3">
            {view === 'history' ? (
              <Button variant="ghost" size="sm" onClick={() => setView('chat')} aria-label="Back to chat"><ChevronLeft className="h-4 w-4" /></Button>
            ) : (
              <Sparkles className="h-4 w-4 text-accent" />
            )}
            <h2 className="flex-1 text-sm font-semibold text-ink">{view === 'history' ? 'Past chats' : ASSISTANT_NAME}</h2>
            {view === 'chat' && hasCredits && (
              <>
                <Button variant="ghost" size="sm" onClick={newChat} aria-label="New chat" title="New chat"><PenSquare className="h-4 w-4" /></Button>
                <Button variant="ghost" size="sm" onClick={openHistory} aria-label="Past chats" title="Past chats"><History className="h-4 w-4" /></Button>
              </>
            )}
            <Button variant="ghost" size="sm" onClick={() => setOpen(false)} aria-label="Close"><X className="h-4 w-4" /></Button>
          </div>

          {!hasCredits ? (
            <div className="flex flex-1 items-center justify-center">
              <EmptyState
                icon={Sparkles}
                title={`${ASSISTANT_NAME} is not in your plan yet`}
                description="Ask questions about your leads, projects and invoices in plain words. Upgrade to a paid plan to turn it on."
                action={<Button as="a" href={upgradeHref(app)}>See plans</Button>}
              />
            </div>
          ) : view === 'history' ? (
            <div className="flex-1 overflow-y-auto px-4 py-3">
              {history === null ? (
                <Loader2 className="mx-auto mt-8 h-5 w-5 animate-spin text-ink-3" />
              ) : history.length === 0 ? (
                <p className="mt-8 text-center text-sm text-ink-2">No saved chats.</p>
              ) : (
                <>
                  <ul className="space-y-1">
                    {history.map((c) => (
                      <li key={c.id} className="group flex items-center gap-2 rounded-ctl px-2 py-2 hover:bg-canvas">
                        <button type="button" onClick={() => openConversation(c.id)} className="min-w-0 flex-1 text-left">
                          <span className="block truncate text-sm text-ink">{c.title || 'Chat'}</span>
                          <span className="block text-xs text-ink-3">{when(c.lastMessageAt)}</span>
                        </button>
                        <Button variant="ghost" size="sm" onClick={() => removeOne(c.id)} aria-label={`Delete ${c.title || 'chat'}`}><Trash2 className="h-4 w-4" /></Button>
                      </li>
                    ))}
                  </ul>
                  <div className="mt-4 border-t border-line pt-3">
                    {confirmAll ? (
                      <div className="flex items-center gap-2">
                        <span className="flex-1 text-sm text-ink-2">Delete all chats? This cannot be undone.</span>
                        <Button variant="danger" size="sm" onClick={removeEverything}>Delete all</Button>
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
          ) : (
            <>
              <div className="flex-1 space-y-4 overflow-y-auto px-4 py-4">
                {messages.length === 0 ? (
                  <div className="pt-6">
                    <h3 className="text-base font-semibold text-ink">What would you like to know?</h3>
                    <p className="mt-1 text-sm text-ink-2">Ask about the apps your team uses. I read your data, and only what your role allows.</p>
                    <div className="mt-4 flex flex-col gap-2">
                      {suggestions.map((s) => (
                        <button key={s} type="button" onClick={() => send(s)} disabled={inputDisabled} className="rounded-card border border-line bg-white px-3 py-2 text-left text-sm text-ink transition-colors hover:bg-canvas disabled:opacity-50">
                          {s}
                        </button>
                      ))}
                    </div>
                    <p className="mt-4 text-xs text-ink-3">Chats are saved until you delete them.</p>
                  </div>
                ) : (
                  messages.map((m, i) => <Bubble key={i} message={m} />)
                )}
                {sending && (
                  <div className="flex items-center gap-2 text-sm text-ink-3">
                    <Loader2 className="h-4 w-4 animate-spin" /> Thinking…
                  </div>
                )}
                <div ref={endRef} />
              </div>

              <div className="shrink-0 border-t border-line px-4 py-3">
                {notice && <p className="mb-2 text-sm text-rose-ink">{notice}</p>}
                {blocked ? (
                  <div className="rounded-card border border-line bg-canvas p-3 text-sm text-ink-2">
                    <p>{blocked.message}</p>
                    {blocked.upgrade && <Button as="a" href={upgradeHref(app)} size="sm" className="mt-2">Upgrade</Button>}
                  </div>
                ) : (
                  <div className="flex items-end gap-2">
                    <Textarea
                      rows={1}
                      resize="none"
                      value={input}
                      maxLength={2000}
                      placeholder={`Ask ${ASSISTANT_NAME}…`}
                      disabled={inputDisabled}
                      onChange={(e) => setInput(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' && !e.shiftKey) {
                          e.preventDefault()
                          send()
                        }
                      }}
                      aria-label={`Message ${ASSISTANT_NAME}`}
                    />
                    <Button onClick={() => send()} disabled={inputDisabled || !input.trim()} aria-label="Send" className="!px-3">
                      <ArrowUp className="h-4 w-4" />
                    </Button>
                  </div>
                )}
                {line && !blocked && <p className="mt-2 text-xs text-ink-3">{line}</p>}
              </div>
            </>
          )}
        </div>
      )}
    </>
  )
}

export default FudgeAssistant
