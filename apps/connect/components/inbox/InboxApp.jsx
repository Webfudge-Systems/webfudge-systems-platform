'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Button } from '@webfudge/ui'
import { useAuth } from '@webfudge/auth'
import { inboxApi } from '../../lib/api'
import { connectStream } from '../../lib/sse'
import { shortcutFor, upsertConversation } from '../../lib/inbox'
import { useConnectRole } from '../../lib/useConnectRole'
import ConversationList from './ConversationList'
import Thread from './Thread'
import SidePanel from './SidePanel'
import ConnectPageHeader from '../ConnectPageHeader'

const DEFAULT_FILTERS = { scope: 'all', status: 'open', channel: '', tag: '', search: '' }

export default function InboxApp() {
  const { user } = useAuth()
  const { role } = useConnectRole()
  const me = useMemo(() => ({ id: user?.id }), [user?.id])
  const [filters, setFilters] = useState(DEFAULT_FILTERS)
  const [items, setItems] = useState([])
  const [loading, setLoading] = useState(true)
  const [activeId, setActiveId] = useState(null)
  const [messages, setMessages] = useState([])
  const [hasMore, setHasMore] = useState(null)
  const [notes, setNotes] = useState([])
  const [presence, setPresence] = useState([])
  const [channels, setChannels] = useState([])
  const [agents, setAgents] = useState([])
  const [canned, setCanned] = useState([])
  const [counts, setCounts] = useState(null)
  const [streamStatus, setStreamStatus] = useState('reconnecting')
  const [error, setError] = useState('')
  const [assignOpen, setAssignOpen] = useState(false)
  const [pane, setPane] = useState('list') // phone width: list | thread | info
  const [now, setNow] = useState(() => new Date())
  const composerRef = useRef(null)
  const stateRef = useRef({})
  const [linked, setLinked] = useState(null) // the chat a link opened, when the current filters hide it
  const active = items.find((c) => c.id === activeId) || (linked?.id === activeId ? linked : null)
  stateRef.current = { filters, activeId, role, me, items }

  const loadCounts = useCallback(() => inboxApi.counts().then((r) => setCounts(r.data)).catch(() => {}), [])
  const loadList = useCallback(async () => {
    try {
      const { scope, status, channel, tag, search } = stateRef.current.filters
      const r = await inboxApi.conversations({ scope, status, channel, tag, search })
      setItems(r.data)
    } catch (e) {
      setError(e.message)
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => { const t = setTimeout(loadList, filters.search ? 250 : 0); return () => clearTimeout(t) }, [filters, loadList])
  useEffect(() => {
    inboxApi.channels().then((r) => setChannels(r.data)).catch(() => {})
    inboxApi.agents().then((r) => setAgents(r.data)).catch(() => {})
    inboxApi.canned().then((r) => setCanned(r.data)).catch(() => {})
    loadCounts()
    const tick = setInterval(() => setNow(new Date()), 30000)
    return () => clearInterval(tick)
  }, [loadCounts])

  // open conversation: messages, notes, mark read, presence heartbeat
  useEffect(() => {
    if (!activeId) return undefined
    let live = true
    setMessages([]); setNotes([]); setPresence([]); setError(''); setHasMore(null)
    inboxApi.messages(activeId).then((r) => { if (live) { setMessages(r.data); setHasMore(r.meta?.hasMore ? r.data[0]?.id : null) } }).catch((e) => live && setError(e.message))
    inboxApi.notes(activeId).then((r) => live && setNotes(r.data)).catch(() => {})
    inboxApi.markRead(activeId).then(loadCounts).catch(() => {})
    const beat = () => inboxApi.presence(activeId, 'viewing').then((r) => live && setPresence(r.data.users)).catch(() => {})
    beat()
    const hb = setInterval(beat, 20000)
    return () => { live = false; clearInterval(hb); inboxApi.presence(activeId, 'left').catch(() => {}) }
  }, [activeId, loadCounts])

  // realtime
  useEffect(() => connectStream({
    onStatus: setStreamStatus,
    onOpen: () => { loadList(); loadCounts() }, // resync after (re)connect: nothing missed while offline
    onEvent: (ev) => {
      const s = stateRef.current
      if (ev.type === 'conversation.created' || ev.type === 'conversation.updated') {
        setItems((list) => upsertConversation(list, ev.conversation, s.filters, s.me.id, s.role))
        setLinked((l) => (l?.id === ev.conversation.id ? ev.conversation : l))
        loadCounts()
      } else if (ev.type === 'message.created' && ev.conversationId === s.activeId) {
        setMessages((m) => (m.some((x) => x.id === ev.message.id) ? m : [...m, ev.message]))
        if (ev.message.direction === 'inbound') inboxApi.markRead(s.activeId).catch(() => {})
      } else if (ev.type === 'message.updated' && ev.conversationId === s.activeId) {
        setMessages((m) => m.map((x) => (x.id === ev.message.id ? ev.message : x))) // C5: delivery / read / failed ticks
      } else if (ev.type === 'note.created' && ev.conversationId === s.activeId) {
        setNotes((n) => (n.some((x) => x.id === ev.note.id) ? n : [...n, ev.note]))
      } else if (ev.type === 'presence.updated' && ev.conversationId === s.activeId) {
        setPresence(ev.users)
      }
    },
  }), [loadList, loadCounts])

  const select = useCallback((id) => { setActiveId(id); setAssignOpen(false); setPane('thread') }, [])
  // /inbox?c=<id> (from Nexa, orders, notifications) opens that chat
  useEffect(() => {
    const q = new URLSearchParams(window.location.search)
    const id = Number(q.get('c') || q.get('conversation'))
    if (!id) return
    inboxApi.conversation(id).then((r) => { setLinked(r.data); select(r.data.id) }).catch(() => setError('That chat could not be opened. It may have been removed.'))
  }, [select])
  const refreshLinked = (conv) => setLinked((l) => (l?.id === conv.id ? conv : l))
  const patch = (conv) => setItems((list) => upsertConversation(list, conv, stateRef.current.filters, stateRef.current.me.id, stateRef.current.role).concat([]))
  const act = async (fn) => {
    setError('')
    try { const r = await fn(); if (r?.data?.id) { patch(r.data); if ('unreadCount' in r.data) refreshLinked(r.data) }; return true } catch (e) { setError(e.message); if (e.status === 409) loadList(); return false }
  }
  const onSend = (text) => act(() => inboxApi.send(activeId, text))
  const onSendTemplate = (template) => act(() => inboxApi.sendTemplate(activeId, template))
  const onNote = (text) => act(() => inboxApi.addNote(activeId, text))
  const onAssign = (userId) => { setAssignOpen(false); return act(() => inboxApi.assign(activeId, userId)) }
  const onStatus = (status) => act(() => inboxApi.setStatus(activeId, status))
  const onTags = (tags) => act(() => inboxApi.setTags(activeId, tags))
  const more = () => inboxApi.messages(activeId, hasMore).then((r) => { setMessages((m) => [...r.data, ...m]); setHasMore(r.meta?.hasMore ? r.data[0]?.id : null) })

  // keyboard shortcuts
  useEffect(() => {
    const onKeyDown = (e) => {
      const a = shortcutFor(e)
      if (!a) return
      const { items: list, activeId: id } = stateRef.current
      const i = list.findIndex((c) => c.id === id)
      if (a === 'next' || a === 'prev') {
        const n = list[Math.min(list.length - 1, Math.max(0, i + (a === 'next' ? 1 : -1)))]
        if (n) { e.preventDefault(); select(n.id) }
      } else if (id && a === 'resolve') { e.preventDefault(); const c = list[i]; onStatus(c?.status === 'resolved' ? 'open' : 'resolved') }
      else if (id && a === 'assign') { e.preventDefault(); setAssignOpen((v) => !v) }
      else if (id && a === 'canned') { e.preventDefault(); composerRef.current?.focus(); }
      else if (a === 'close') { setAssignOpen(false); setPane('list') }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  })

  const tags = useMemo(() => [...new Set(items.flatMap((c) => c.tags || []))].sort(), [items])
  const colBase = 'h-full min-h-0 overflow-hidden rounded-card bg-white shadow-card'
  return (
    <div className="flex h-[calc(100dvh-2.5rem)] min-h-[36rem] flex-col p-4 md:p-6">
      <ConnectPageHeader title="Inbox" subtitle="Every customer conversation in one shared queue." />
      <div className="grid min-h-0 flex-1 grid-cols-1 gap-4 lg:grid-cols-[20rem_minmax(0,1fr)] xl:grid-cols-[20rem_minmax(0,1fr)_20rem]">
      <div className={`${colBase} ${pane === 'list' ? 'block' : 'hidden'} lg:block`}>
        <ConversationList items={items} loading={loading} activeId={activeId} onSelect={select} filters={filters} setFilters={setFilters} channels={channels} tags={tags} counts={counts} now={now} role={role} status={streamStatus} />
      </div>
      <div className={`${colBase} ${pane === 'thread' ? 'block' : 'hidden'} lg:block`}>
        {active ? (
          <Thread conv={active} messages={messages} notes={notes} agents={agents} canned={canned} me={me} role={role} presence={presence} now={now} assignOpen={assignOpen} setAssignOpen={setAssignOpen}
            composerRef={composerRef} onBack={() => setPane('list')} onInfo={() => setPane('info')} onSend={onSend} onSendTemplate={onSendTemplate} onNote={onNote} onAssign={onAssign} onStatus={onStatus} error={error} hasMore={hasMore} onMore={more} />
        ) : (
          <div className="flex h-full items-center justify-center p-6 text-center text-sm text-ink-2">{error || 'Pick a conversation. Use j / k to move through the list.'}</div>
        )}
      </div>
      <div className={`${colBase} ${pane === 'info' ? 'block' : 'hidden'} xl:block`}>
        {active ? (
          <div className="h-full">
            <Button onClick={() => setPane('thread')} variant="secondary" rounded="pill" size="sm">← Back to thread</Button>
            <SidePanel conv={active} onTags={onTags} />
          </div>
        ) : null}
      </div>
      </div>
    </div>
  )
}
