'use client'

import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { clsx } from 'clsx'
import { ArrowLeft, AtSign, MessageSquare, PanelRight, Paperclip, Search, Send, X } from 'lucide-react'
import { ListSkeleton } from '../../feedback'
import { encodeMentions } from '../../utils/chatMentions'
import { Avatar } from '../Avatar'
import { Button } from '../Button'
import { ChatMessageAttachments } from '../ChatMessageAttachments'
import { ChatMessageText } from '../ChatMessageText'
import { EmptyState } from '../EmptyState'
import { InlineNotice } from '../InlineNotice'
import { Input } from '../Input'
import { MentionComposer } from '../MentionComposer'
import { RecordAvatar } from './RecordAvatar'
import { clock, commentFiles, commentText, initials, personLabel, previewText, toDays } from './threads'

const MAX_FILES = 5
const MAX_LENGTH = 5000

function IconButton({ label, active, className, children, ...props }) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      className={clsx(
        'grid h-9 w-9 shrink-0 place-items-center rounded-full transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/40 disabled:opacity-40',
        active ? 'bg-canvas text-ink' : 'text-ink-2 hover:bg-canvas hover:text-ink',
        className
      )}
      {...props}
    >
      {children}
    </button>
  )
}

/** Messages one person sent in one go: their name and picture once, then the bubbles. */
function Run({ run, directory, apiBase }) {
  const name = personLabel(run.actor, directory)
  return (
    <div className={clsx('flex gap-3', run.mine && 'justify-end')}>
      {run.mine ? null : <Avatar size="md" fallback={initials(name)} title={name} className="mt-5 bg-canvas-2 text-ink-2" />}
      <div className={clsx('flex min-w-0 max-w-[85%] flex-col gap-1 sm:max-w-[34rem]', run.mine ? 'items-end' : 'items-start')}>
        <p className="px-1 text-xs text-ink-3">
          {run.mine ? null : <span className="mr-1.5 font-medium text-ink">{name}</span>}
          <time dateTime={run.messages[0].createdAt}>{clock(run.messages[0].createdAt)}</time>
        </p>
        {run.messages.map((msg, i) => (
          <div
            key={msg.id}
            title={clock(msg.createdAt)}
            className={clsx(
              'max-w-full rounded-card px-4 py-2.5 text-sm leading-relaxed text-ink',
              run.mine ? 'bg-accent-soft' : 'bg-canvas',
              i === 0 && (run.mine ? 'rounded-tr-md' : 'rounded-tl-md')
            )}
          >
            {msg.meta?.commentKind === 'next_connect' ? <p className="text-xs font-medium text-ink-2">Next connect reason</p> : null}
            {commentText(msg) ? (
              <p className="whitespace-pre-wrap break-words">
                <ChatMessageText text={commentText(msg)} mentionClassName="font-semibold text-accent" linkClassName="break-all underline decoration-ink-3 underline-offset-2 hover:decoration-ink" />
              </p>
            ) : null}
            <ChatMessageAttachments attachments={commentFiles(msg)} apiBase={apiBase} />
          </div>
        ))}
      </div>
    </div>
  )
}

function Composer({ name, people, uploadFiles, canReply, onSend }) {
  const [draft, setDraft] = useState('')
  const [files, setFiles] = useState([])
  const [sending, setSending] = useState(false)
  const [error, setError] = useState('')
  const textRef = useRef(null)
  const fileRef = useRef(null)
  const empty = !draft.trim() && !files.length

  if (!canReply) return <p className="shrink-0 border-t border-line px-5 py-4 text-sm text-ink-2">You can read this conversation, but your role can’t reply here.</p>

  const send = async () => {
    if (empty || sending) return
    const text = encodeMentions(draft.trim(), people)
    if (text.length > MAX_LENGTH) return setError(`That message is too long. Keep it under ${MAX_LENGTH.toLocaleString('en-IN')} characters.`)
    setSending(true)
    setError('')
    try {
      await onSend(text, files)
      setDraft('')
      setFiles([])
    } catch (e) {
      setError(e?.message || 'Your message was not sent. Try again.')
    } finally {
      setSending(false)
      requestAnimationFrame(() => textRef.current?.focus())
    }
  }

  const startMention = () => {
    const el = textRef.current
    if (!el) return
    el.focus()
    // insertText keeps undo working and fires the input event the mention list listens to.
    const before = draft.slice(0, el.selectionStart ?? draft.length)
    document.execCommand('insertText', false, before && !/\s$/.test(before) ? ' @' : '@')
  }

  return (
    <div className="shrink-0 px-4 pb-4 pt-2 md:px-5 md:pb-5">
      {error ? <InlineNotice tone="error" className="mb-2">{error}</InlineNotice> : null}
      <div className="rounded-card border border-line bg-white transition-colors focus-within:border-accent/60 focus-within:ring-2 focus-within:ring-accent/25">
        {files.length ? (
          <ul className="flex flex-wrap gap-2 px-4 pt-3">
            {files.map((file, i) => (
              <li key={`${file.name}-${i}`} className="flex max-w-full items-center gap-1.5 rounded-pill bg-canvas py-1 pl-3 pr-1 text-xs text-ink">
                <span className="max-w-[12rem] truncate">{file.name}</span>
                <button type="button" aria-label={`Remove ${file.name}`} disabled={sending} onClick={() => setFiles(files.filter((_, n) => n !== i))} className="grid h-5 w-5 place-items-center rounded-full text-ink-2 hover:bg-canvas-2 hover:text-ink">
                  <X className="h-3 w-3" aria-hidden />
                </button>
              </li>
            ))}
          </ul>
        ) : null}
        <div className="px-4 pt-3">
          <MentionComposer
            textareaRef={textRef}
            value={draft}
            onChange={setDraft}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
                e.preventDefault()
                send()
              }
            }}
            mentionUsers={people}
            plainMentions
            disabled={sending}
            placeholder={`Message about ${name}`}
            textareaClassName="block w-full resize-none bg-transparent text-sm leading-relaxed text-ink placeholder-ink-3 outline-none"
            minHeightPx={24}
            maxHeightPx={160}
          />
        </div>
        <div className="flex items-center gap-1 p-2">
          {uploadFiles ? (
            <>
              <input
                ref={fileRef}
                type="file"
                multiple
                hidden
                onChange={(e) => {
                  const picked = Array.from(e.target.files || [])
                  e.target.value = ''
                  setFiles((prev) => [...prev, ...picked].slice(0, MAX_FILES))
                }}
              />
              <IconButton label="Attach files (up to 5)" disabled={sending || files.length >= MAX_FILES} onClick={() => fileRef.current?.click()}>
                <Paperclip className="h-4 w-4" aria-hidden />
              </IconButton>
            </>
          ) : null}
          {people.length ? (
            <IconButton label="Mention a teammate" disabled={sending} onMouseDown={(e) => e.preventDefault()} onClick={startMention}>
              <AtSign className="h-4 w-4" aria-hidden />
            </IconButton>
          ) : null}
          <span className="ml-auto hidden pr-2 text-xs text-ink-3 sm:block">Shift + Enter for a new line</span>
          <Button size="sm" className="ml-auto h-9 sm:ml-0" onClick={send} disabled={empty} loading={sending}>
            <Send className="mr-1.5 h-4 w-4" aria-hidden />
            Send
          </Button>
        </div>
      </div>
    </div>
  )
}

export function ConversationView({ conversation, kind, messages, loading, error, onRetry, me, directory, people, newSince, apiBase, uploadFiles, canReply, onSend, onBack, detailsOpen, onToggleDetails }) {
  const [search, setSearch] = useState(null) // null = closed
  const scrollRef = useRef(null)

  useEffect(() => setSearch(null), [conversation.key])

  const shown = useMemo(() => {
    const q = (search || '').trim().toLowerCase()
    if (!q) return messages
    return messages.filter((m) => `${previewText(m)} ${personLabel(m.actor, directory)}`.toLowerCase().includes(q))
  }, [messages, search, directory])
  const days = useMemo(() => toDays(shown, { me, newSince: search ? 0 : newSince }), [shown, me, newSince, search])

  // Open at the newest message, and follow new ones unless the reader has scrolled up.
  const pinned = useRef(true)
  useEffect(() => { pinned.current = true }, [conversation.key])
  const lastId = messages[messages.length - 1]?.id
  useLayoutEffect(() => {
    const el = scrollRef.current
    if (el && pinned.current) el.scrollTop = el.scrollHeight
  }, [lastId, loading, conversation.key])

  return (
    <section aria-label={`Conversation about ${conversation.name}`} className="flex h-full min-h-0 min-w-0 flex-col">
      <header className="flex h-[4.25rem] shrink-0 items-center gap-3 border-b border-line px-4 md:px-5">
        <IconButton label="Back to conversations" onClick={onBack} className="-ml-2 lg:hidden"><ArrowLeft className="h-4 w-4" aria-hidden /></IconButton>
        <RecordAvatar name={conversation.name} kind={kind} />
        <div className="min-w-0 flex-1">
          <h2 className="truncate text-base font-semibold text-ink">{conversation.name}</h2>
          <p className="truncate text-xs text-ink-2">{kind.label} · {[...conversation.people.values()].map((p) => personLabel(p, directory)).join(', ')}</p>
        </div>
        <IconButton label="Search this conversation" active={search !== null} aria-expanded={search !== null} onClick={() => setSearch(search === null ? '' : null)}><Search className="h-4 w-4" aria-hidden /></IconButton>
        <IconButton label={detailsOpen ? 'Hide details' : 'Show details'} active={detailsOpen} aria-expanded={detailsOpen} onClick={onToggleDetails}><PanelRight className="h-4 w-4" aria-hidden /></IconButton>
      </header>

      {search !== null ? (
        <div className="shrink-0 border-b border-line px-4 py-2.5 md:px-5">
          <Input autoFocus type="search" icon={Search} aria-label="Search this conversation" placeholder="Search this conversation" value={search} onChange={(e) => setSearch(e.target.value)} onKeyDown={(e) => e.key === 'Escape' && setSearch(null)} />
        </div>
      ) : null}

      <div
        ref={scrollRef}
        onScroll={(e) => { pinned.current = e.target.scrollHeight - e.target.scrollTop - e.target.clientHeight < 80 }}
        className="min-h-0 flex-1 overflow-y-auto px-4 py-4 md:px-5"
      >
        {loading ? (
          <ListSkeleton rows={5} label="Loading messages" />
        ) : error ? (
          <div className="space-y-3">
            <InlineNotice tone="error">{error}</InlineNotice>
            <Button variant="secondary" size="sm" onClick={onRetry}>Try again</Button>
          </div>
        ) : !shown.length ? (
          <EmptyState icon={search ? Search : MessageSquare} title={search ? 'No messages match' : 'No messages yet'} />
        ) : (
          <div className="fudge-fade space-y-5" key={conversation.key}>
            {days.map((day) => (
              <div key={day.label} className="space-y-5">
                <p className="text-center text-xs font-medium text-ink-3">{day.label}</p>
                {day.runs.map((run) => (
                  <div key={run.key} className="space-y-4">
                    {run.firstNew ? (
                      <p className="flex items-center gap-3 text-xs font-medium text-accent before:h-px before:flex-1 before:bg-accent-soft after:h-px after:flex-1 after:bg-accent-soft">New</p>
                    ) : null}
                    <Run run={run} directory={directory} apiBase={apiBase} />
                  </div>
                ))}
              </div>
            ))}
          </div>
        )}
      </div>

      <Composer key={conversation.key} name={conversation.name} people={people} uploadFiles={uploadFiles} canReply={canReply} onSend={onSend} />
    </section>
  )
}
