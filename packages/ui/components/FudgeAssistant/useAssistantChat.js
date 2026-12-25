'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { assistantApi } from './assistantApi'

/** "12% of today's usage used" from the token meter; null while unknown. */
/** Maps stored messages to UI messages, attaching each proposal's live state (confirmed, cancelled, ...). */
async function withLive(rows) {
  const stored = rows.flatMap((x) => x.proposals || [])
  let live = {}
  if (stored.length) {
    try {
      live = Object.fromEntries((await assistantApi.actions()).map((a) => [a.id, a]))
    } catch {
      /* cards then show as waiting; the server still checks on every click */
    }
  }
  return rows.map((x) => ({ role: x.role, content: x.content, sources: x.sources, proposals: (x.proposals || []).map((p) => ({ ...p, live: live[p.proposalId] })) }))
}

export function usageSummary(meter) {
  if (!meter?.day?.tokens) return null
  const pct = (b) => (b && b.limit > 0 && b.used > 0 ? Math.min(100, Math.max(1, Math.round((b.used / b.limit) * 100))) : 0)
  const day = pct(meter.day.tokens)
  const week = pct(meter.week?.tokens)
  const dayHigher = day >= week
  return { day, week, text: dayHigher ? `${day}% of today's usage used` : `${week}% of this week's usage used`, high: Math.max(day, week) >= 80 }
}

/**
 * All the chat state and calls, shared by the side panel and the full-page view. Chats live on the
 * server per user and organization (not per app), so opening a chat started in another app works:
 * `restore` loads the most recent conversation.
 */
export function useAssistantChat({ active = true } = {}) {
  const [messages, setMessages] = useState([])
  const [conversationId, setConversationId] = useState(null)
  const [input, setInput] = useState('')
  const [sending, setSending] = useState(false)
  const [meter, setMeter] = useState(null)
  const [blocked, setBlocked] = useState(null)
  const [notice, setNotice] = useState('')
  const [suggestions, setSuggestions] = useState([])
  const [history, setHistory] = useState(null)
  const [restoring, setRestoring] = useState(false)
  const startedRef = useRef(false)

  const restore = useCallback(async () => {
    setRestoring(true)
    try {
      const [list, m, s] = await Promise.all([assistantApi.conversations(), assistantApi.meter().catch(() => null), assistantApi.suggestions().catch(() => null)])
      if (m) setMeter(m)
      setSuggestions(s?.suggestions || [])
      setHistory(list)
      if (list?.length) {
        const c = await assistantApi.conversation(list[0].id)
        setMessages(await withLive(c.messages))
        setConversationId(c.id)
      }
    } catch (err) {
      setNotice(err.message)
    } finally {
      setRestoring(false)
    }
  }, [])

  // The first time the chat is shown, pick up where the user left off, whichever app they were in.
  useEffect(() => {
    if (!active || startedRef.current) return
    startedRef.current = true
    restore()
  }, [active, restore])

  const newChat = useCallback(() => {
    setMessages([])
    setConversationId(null)
    setNotice('')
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
        setMessages((m) => [...m, { role: 'assistant', content: r.reply, sources: r.sources, proposals: r.proposals || [] }])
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

  const loadHistory = useCallback(async () => {
    try {
      setHistory(await assistantApi.conversations())
    } catch (err) {
      setHistory([])
      setNotice(err.message)
    }
  }, [])

  const open = useCallback(async (id) => {
    try {
      const c = await assistantApi.conversation(id)
      setMessages(await withLive(c.messages))
      setConversationId(c.id)
      setNotice('')
      return true
    } catch (err) {
      setNotice(err.message)
      return false
    }
  }, [])

  const remove = useCallback(
    async (id) => {
      try {
        await assistantApi.remove(id)
        setHistory((h) => (h || []).filter((c) => c.id !== id))
        if (id === conversationId) newChat()
      } catch (err) {
        setNotice(err.message)
      }
    },
    [conversationId, newChat]
  )

  const removeAll = useCallback(async () => {
    try {
      await assistantApi.removeAll()
      setHistory([])
      newChat()
    } catch (err) {
      setNotice(err.message)
    }
  }, [newChat])

  return { messages, input, setInput, sending, meter, blocked, notice, suggestions, history, restoring, conversationId, send, newChat, loadHistory, open, remove, removeAll }
}
