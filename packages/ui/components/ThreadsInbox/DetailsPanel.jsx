'use client'

import { useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import { ArrowLeft, ArrowUpRight } from 'lucide-react'
import { Skeleton } from '../../feedback'
import { Avatar } from '../Avatar'
import { Button } from '../Button'
import { ChatMessageAttachments } from '../ChatMessageAttachments'
import { RecordAvatar } from './RecordAvatar'
import { commentFiles, initials, isMine, personLabel } from './threads'

function Section({ title, children }) {
  return (
    <div className="border-t border-line px-5 py-5">
      <h3 className="mb-3 text-[13px] font-semibold text-ink">{title}</h3>
      {children}
    </div>
  )
}

/** Who and what this conversation is about, so nobody has to leave the chat to check. */
export function DetailsPanel({ conversation, kind, messages, directory, me, apiBase, onBack }) {
  const [state, setState] = useState({ key: null, rows: null })

  useEffect(() => {
    let live = true
    setState({ key: conversation.key, rows: null })
    Promise.resolve(kind.fetchDetails?.(conversation.id))
      .then((rows) => live && setState({ key: conversation.key, rows: rows || [] }))
      .catch(() => live && setState({ key: conversation.key, rows: [], failed: true }))
    return () => { live = false }
  }, [conversation.key, conversation.id, kind])

  const people = useMemo(() => {
    const map = new Map()
    for (const m of messages) {
      const key = String(m.actor?.id ?? m.actor?.username ?? '')
      const row = map.get(key) || { key, actor: m.actor, mine: isMine(m, me), count: 0 }
      row.count += 1
      map.set(key, row)
    }
    return [...map.values()].sort((a, b) => b.count - a.count)
  }, [messages, me])
  const files = useMemo(() => messages.flatMap(commentFiles).reverse(), [messages])
  const rows = state.rows?.filter((r) => r.value)

  return (
    <aside aria-label="Details" className="h-full min-h-0 overflow-y-auto">
      <div className="p-3 pb-0 xl:hidden">
        <Button variant="ghost" size="sm" onClick={onBack}><ArrowLeft className="mr-1.5 h-4 w-4" aria-hidden />Back to chat</Button>
      </div>
      <div className="flex flex-col items-center px-5 pb-5 pt-6 text-center">
        <RecordAvatar name={conversation.name} kind={kind} size="xl" />
        <p className="mt-3 max-w-full break-words text-base font-semibold text-ink">{conversation.name}</p>
        <p className="text-xs text-ink-2">{kind.label}</p>
        <Button as={Link} href={kind.href(conversation.id)} variant="secondary" size="sm" className="mt-4 w-full">
          Open {kind.label.toLowerCase()}
          <ArrowUpRight className="ml-1.5 h-4 w-4" aria-hidden />
        </Button>
      </div>

      {!rows ? (
        <div className="space-y-4 border-t border-line px-5 py-5" role="status" aria-label="Loading details">
          {[0, 1, 2, 3].map((i) => (
            <div key={i} className="flex gap-10"><Skeleton className="h-3 w-14" /><Skeleton className="h-3 w-24" /></div>
          ))}
        </div>
      ) : state.failed ? (
        <p className="border-t border-line px-5 py-5 text-[13px] text-ink-2">The details could not be loaded.</p>
      ) : rows.length ? (
        <dl className="fudge-fade space-y-3 border-t border-line px-5 py-5">
          {rows.map((r) => (
            <div key={r.label} className="flex items-baseline gap-3 text-[13px]">
              <dt className="w-[5.5rem] shrink-0 text-ink-2">{r.label}</dt>
              <dd className="min-w-0 flex-1 break-words font-medium text-ink">
                {r.href ? <a href={r.href} className="break-all underline-offset-2 hover:underline">{r.value}</a> : r.value}
              </dd>
            </div>
          ))}
        </dl>
      ) : null}

      {people.length ? (
        <Section title="In this conversation">
          <ul className="space-y-3">
            {people.map((p) => {
              const name = personLabel(p.actor, directory)
              return (
                <li key={p.key} className="flex items-center gap-3">
                  <Avatar size="md" fallback={initials(name)} className={p.mine ? undefined : 'bg-canvas-2 text-ink-2'} />
                  <span className="min-w-0 flex-1 truncate text-[13px] text-ink">{name}{p.mine ? ' (you)' : ''}</span>
                  <span className="shrink-0 text-xs tabular-nums text-ink-3">{p.count} {p.count === 1 ? 'message' : 'messages'}</span>
                </li>
              )
            })}
          </ul>
        </Section>
      ) : null}

      {files.length ? (
        <Section title="Shared files">
          <div className="-mt-2"><ChatMessageAttachments attachments={files} apiBase={apiBase} /></div>
        </Section>
      ) : null}
    </aside>
  )
}
