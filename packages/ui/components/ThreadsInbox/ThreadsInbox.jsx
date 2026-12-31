'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { clsx } from 'clsx'
import { MessageSquare } from 'lucide-react'
import { EmptyState } from '../EmptyState'
import { ConversationList } from './ConversationList'
import { ConversationView } from './ConversationView'
import { DetailsPanel } from './DetailsPanel'
import { mergeComments, personLabel, previewText, toConversations } from './threads'

const PAGE = 100
const REFRESH_MS = 30000
const WIDE = '(min-width: 1280px)'

function readSeen(key) {
  try {
    const saved = JSON.parse(window.localStorage.getItem(key))
    if (saved?.since) return saved
  } catch { /* first visit, or storage is blocked */ }
  return { since: new Date().toISOString() }
}

/**
 * Team conversations about records: list, chat, and details about the record. Used by Grow
 * (leads, deals, contacts, clients) and Work (projects, tasks), so both read the same.
 *
 * Unread counts are kept in this browser (`storageKey`), per person.
 *
 * @param {Record<string, {
 *   label: string, plural: string, icon: React.ComponentType, tint?: string,
 *   href: (id) => string,
 *   fetchMessages: (id) => Promise<{ data: object[] }>, newest first
 *   addMessage: (id, { comment, attachments }) => Promise<{ data: object }>,
 *   fetchDetails?: (id) => Promise<{ label: string, value: React.ReactNode, href?: string }[]>,
 *   canReply?: () => boolean,
 * }>} kinds keep this object outside the component
 * @param {(opts: { limit: number, start: number }) => Promise<{ data: object[], total: number }>} fetchFeed
 */
export function ThreadsInbox({ kinds, fetchFeed, fetchPeople, currentUserId: me = null, uploadFiles, apiBase, storageKey, emptyDescription, className }) {
  const [comments, setComments] = useState([])
  const [total, setTotal] = useState(0)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [loadingOlder, setLoadingOlder] = useState(false)
  const [filters, setFilters] = useState({ search: '', view: 'all', type: '' })
  const [people, setPeople] = useState([])
  const [seen, setSeen] = useState({})
  const [active, setActive] = useState(null) // { key, type, id, newSince }
  const [chat, setChat] = useState({ key: null, messages: [], loading: false, error: '' })
  const [pane, setPane] = useState('list') // which column shows on small screens
  const [showDetails, setShowDetails] = useState(true) // the third column on wide screens
  const activeKey = useRef(null)
  const seenKey = `${storageKey}:${me ?? 'me'}`

  // ── People and unread marks ────────────────────────────────────────────────
  useEffect(() => {
    fetchPeople?.().then((list) => setPeople(Array.isArray(list) ? list : [])).catch(() => {})
  }, [fetchPeople])
  const directory = useMemo(() => new Map(people.map((p) => [String(p.id), p])), [people])

  useEffect(() => {
    const saved = readSeen(seenKey)
    setSeen(saved)
    try { window.localStorage.setItem(seenKey, JSON.stringify(saved)) } catch { /* not saved */ }
  }, [seenKey])
  const markSeen = useCallback((key, iso) => {
    setSeen((prev) => {
      if (!iso || (prev[key] && prev[key] >= iso)) return prev
      const next = { ...prev, [key]: iso }
      try { window.localStorage.setItem(seenKey, JSON.stringify(next)) } catch { /* not saved */ }
      return next
    })
  }, [seenKey])

  // ── List ───────────────────────────────────────────────────────────────────
  const loadList = useCallback(async ({ quiet = false } = {}) => {
    if (!quiet) { setLoading(true); setError('') }
    try {
      const res = await fetchFeed({ limit: PAGE, start: 0 })
      setComments((prev) => (quiet ? mergeComments(prev, res?.data || []) : mergeComments(res?.data || [])))
      setTotal(res?.total || 0)
      setError('')
    } catch (e) {
      if (!quiet) setError(e?.message || 'The conversations could not be loaded.')
    } finally {
      if (!quiet) setLoading(false)
    }
  }, [fetchFeed])

  const loadOlder = async () => {
    setLoadingOlder(true)
    try {
      const res = await fetchFeed({ limit: PAGE, start: comments.length })
      setComments((prev) => mergeComments(prev, res?.data || []))
    } catch { /* the button stays, so it can be tried again */ } finally {
      setLoadingOlder(false)
    }
  }

  const all = useMemo(() => toConversations(comments, { kinds, me, seen }), [comments, kinds, me, seen])
  const list = useMemo(() => {
    const q = filters.search.trim().toLowerCase()
    return all.filter((c) => {
      if (filters.type && c.type !== filters.type) return false
      // The open one stays put, so reading it does not pull it out from under the reader.
      if (filters.view === 'unread' && !c.unread && c.key !== active?.key) return false
      if (filters.view === 'mentions' && !c.mentioned) return false
      if (!q) return true
      return `${c.name} ${previewText(c.latest)} ${[...c.people.values()].map((p) => personLabel(p, directory)).join(' ')}`.toLowerCase().includes(q)
    })
  }, [all, filters, active, directory])

  // ── Chat ───────────────────────────────────────────────────────────────────
  const loadChat = useCallback(async (type, id, { quiet = false } = {}) => {
    const key = `${type}:${id}`
    if (!quiet) setChat({ key, messages: [], loading: true, error: '' })
    try {
      const res = await kinds[type].fetchMessages(id)
      if (activeKey.current !== key) return
      const messages = [...(res?.data || [])].reverse()
      setChat({ key, messages, loading: false, error: '' })
      markSeen(key, messages[messages.length - 1]?.createdAt)
    } catch (e) {
      if (activeKey.current === key && !quiet) setChat({ key, messages: [], loading: false, error: e?.message || 'The messages could not be loaded.' })
    }
  }, [kinds, markSeen])

  const open = useCallback((c, { reveal = true } = {}) => {
    if (reveal) setPane('chat')
    if (activeKey.current === c.key) return
    activeKey.current = c.key
    const last = c.unread ? Math.max(new Date(seen.since || 0).getTime(), new Date(seen[c.key] || 0).getTime()) : 0
    setActive({ key: c.key, type: c.type, id: c.id, newSince: last })
    loadChat(c.type, c.id)
    const url = new URL(window.location.href)
    url.searchParams.set('thread', c.key)
    window.history.replaceState(window.history.state, '', url)
  }, [loadChat, seen])

  useEffect(() => { loadList() }, [loadList])

  // Start on the linked conversation, else the newest, so the page never opens on a blank half.
  useEffect(() => {
    if (activeKey.current || !all.length || !seen.since) return
    const linked = all.find((c) => c.key === new URLSearchParams(window.location.search).get('thread'))
    open(linked || all[0], { reveal: Boolean(linked) })
  }, [all, open, seen.since])

  // Keep itself up to date; nothing on screen changes until the new data is there.
  useEffect(() => {
    const refresh = () => {
      if (document.visibilityState !== 'visible') return
      loadList({ quiet: true })
      const [type, id] = (activeKey.current || '').split(':')
      if (id) loadChat(type, id, { quiet: true })
    }
    const timer = setInterval(refresh, REFRESH_MS)
    document.addEventListener('visibilitychange', refresh)
    return () => { clearInterval(timer); document.removeEventListener('visibilitychange', refresh) }
  }, [loadList, loadChat])

  const send = async (comment, files) => {
    const { type, id, key } = active
    const attachments = files.length ? await uploadFiles(files) : []
    const res = await kinds[type].addMessage(id, { comment, attachments })
    const sent = res?.data
    if (!sent?.id) return loadChat(type, id, { quiet: true })
    setComments((prev) => mergeComments([sent], prev))
    setTotal((n) => n + 1)
    markSeen(key, sent.createdAt)
    setChat((prev) => (prev.key === key ? { ...prev, messages: [...prev.messages.filter((m) => m.id !== sent.id), sent] } : prev))
  }

  const conversation = active && all.find((c) => c.key === active.key)
  const kind = conversation && kinds[conversation.type]
  const messages = chat.key === active?.key ? chat.messages : []
  const toggleDetails = () => (window.matchMedia(WIDE).matches ? setShowDetails((v) => !v) : setPane('details'))

  return (
    <div
      data-fills-page
      className={clsx(
        'grid min-h-[32rem] grid-cols-1 grid-rows-[minmax(0,1fr)] overflow-hidden rounded-card bg-white shadow-card lg:grid-cols-[20rem_minmax(0,1fr)]',
        conversation && showDetails && 'xl:grid-cols-[20rem_minmax(0,1fr)_18rem]',
        className
      )}
    >
      <div className={clsx('min-h-0 lg:block lg:border-r lg:border-line', pane !== 'list' && 'hidden')}>
        <ConversationList
          kinds={kinds}
          conversations={list}
          total={all.length}
          unreadTotal={all.filter((c) => c.unread).length}
          loading={loading}
          error={error}
          onRetry={() => loadList()}
          filters={filters}
          setFilters={setFilters}
          activeKey={active?.key}
          onSelect={open}
          me={me}
          directory={directory}
          hasOlder={comments.length < total}
          loadingOlder={loadingOlder}
          onOlder={loadOlder}
          emptyDescription={emptyDescription}
        />
      </div>

      <div className={clsx('min-h-0 min-w-0', pane === 'chat' ? 'block' : pane === 'details' ? 'hidden xl:block' : 'hidden lg:block')}>
        {conversation ? (
          <ConversationView
            conversation={conversation}
            kind={kind}
            messages={messages}
            loading={chat.loading}
            error={chat.error}
            onRetry={() => loadChat(active.type, active.id)}
            me={me}
            directory={directory}
            people={people}
            newSince={active.newSince}
            apiBase={apiBase}
            uploadFiles={uploadFiles}
            canReply={kind.canReply ? kind.canReply() : true}
            onSend={send}
            onBack={() => setPane('list')}
            detailsOpen={showDetails}
            onToggleDetails={toggleDetails}
          />
        ) : !loading && !error && !all.length ? (
          <div className="flex h-full items-center justify-center">
            <EmptyState icon={MessageSquare} title="Messages show up here" />
          </div>
        ) : null}
      </div>

      {conversation ? (
        <div className={clsx('min-h-0 lg:col-start-2 xl:col-start-3 xl:border-l xl:border-line', pane === 'details' ? 'block' : 'hidden', showDetails ? 'xl:block' : 'xl:hidden')}>
          <DetailsPanel conversation={conversation} kind={kind} messages={messages} directory={directory} me={me} apiBase={apiBase} onBack={() => setPane('chat')} />
        </div>
      ) : null}
    </div>
  )
}

export default ThreadsInbox
