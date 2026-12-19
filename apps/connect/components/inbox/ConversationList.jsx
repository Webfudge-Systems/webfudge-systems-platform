'use client'

import { SelectField } from '@webfudge/ui'
import { Search } from 'lucide-react'
import { contactName, personName } from '../../lib/inbox'
import { Avatar, SentimentBadge, SlaBadge } from './bits'
import { ChannelBadge } from './ChannelBadge'

const SCOPES = [['mine', 'Mine'], ['unassigned', 'Unassigned'], ['all', 'All']]
const sel = 'rounded-lg border border-line bg-white px-2 py-1.5 text-xs text-ink-2 dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-200'

export default function ConversationList({ items, loading, activeId, onSelect, filters, setFilters, channels, tags, counts, now, role, status }) {
  return (
    <section aria-label="Conversations" className="flex h-full min-h-0 flex-col bg-white dark:bg-neutral-950">
      <div className="space-y-2 border-b border-line p-3 dark:border-neutral-800">
        <div className="flex items-center justify-between">
          <h1 className="text-base font-semibold">Inbox</h1>
          <span className={`text-[11px] ${status === 'live' ? 'text-sage-ink' : 'text-sand-ink'}`} role="status">{status === 'live' ? '● Live' : '● Reconnecting…'}</span>
        </div>
        <div className="flex gap-1" role="tablist" aria-label="Scope">
          {SCOPES.map(([k, label]) => {
            const c = counts?.[k]
            return (
              <button key={k} role="tab" aria-selected={filters.scope === k} onClick={() => setFilters({ ...filters, scope: k })}
                className={`flex-1 rounded-lg px-2 py-1.5 text-xs font-medium ${filters.scope === k ? 'bg-accent text-white' : 'bg-canvas text-ink-2 hover:bg-canvas-2 dark:bg-neutral-800 dark:text-neutral-300'}`}>
                {label}{c?.unread ? <span className="ml-1 rounded-full bg-white/90 px-1.5 text-[10px] text-sage-ink">{c.unread}</span> : null}
              </button>
            )
          })}
        </div>
        <label className="relative block">
          <span className="sr-only">Search conversations</span>
          <Search className="pointer-events-none absolute left-2.5 top-2 h-4 w-4 text-ink-3" aria-hidden="true" />
          <input value={filters.search || ''} onChange={(e) => setFilters({ ...filters, search: e.target.value })} placeholder="Search name, phone, message"
            className="w-full rounded-lg border border-line bg-white py-1.5 pl-8 pr-2 text-sm dark:border-neutral-700 dark:bg-neutral-900" />
        </label>
        <div className="flex flex-wrap gap-2">
          <SelectField aria-label="Status" className={sel} value={filters.status || ''} onChange={(e) => setFilters({ ...filters, status: e.target.value })}>
            <option value="">Any status</option><option value="open">Open</option><option value="pending">Pending</option><option value="resolved">Resolved</option>
          </SelectField>
          <SelectField aria-label="Channel" className={sel} value={filters.channel || ''} onChange={(e) => setFilters({ ...filters, channel: e.target.value })}>
            <option value="">All channels</option>
            {channels.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </SelectField>
          <SelectField aria-label="Tag" className={sel} value={filters.tag || ''} onChange={(e) => setFilters({ ...filters, tag: e.target.value })}>
            <option value="">Any tag</option>
            {tags.map((t) => <option key={t} value={t}>{t}</option>)}
          </SelectField>
        </div>
        {role === 'agent' ? <p className="text-[11px] text-ink-2 dark:text-neutral-500">You see your conversations and unassigned ones.</p> : null}
      </div>
      <ul className="min-h-0 flex-1 overflow-y-auto" data-testid="conversation-list">
        {loading ? <li className="p-4 text-sm text-ink-2">Loading…</li> : null}
        {!loading && !items.length ? <li className="p-6 text-center text-sm text-ink-2">No conversations match.</li> : null}
        {items.map((c) => (
          <li key={c.id}>
            <button onClick={() => onSelect(c.id)} aria-current={c.id === activeId ? 'true' : undefined}
              className={`flex w-full gap-3 border-b border-line px-3 py-3 text-left hover:bg-canvas dark:border-neutral-900 dark:hover:bg-neutral-900 ${c.id === activeId ? 'bg-sage dark:bg-emerald-950/40' : ''}`}>
              <Avatar name={contactName(c.contact)} />
              <span className="min-w-0 flex-1">
                <span className="flex items-center justify-between gap-2">
                  <span className={`truncate text-sm ${c.unreadCount ? 'font-semibold' : 'font-medium'}`}>{contactName(c.contact)}</span>
                  <time className="shrink-0 text-[11px] text-ink-3" dateTime={c.lastMessageAt || undefined}>{c.lastMessageAt ? new Date(c.lastMessageAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : ''}</time>
                </span>
                <span className="mt-0.5 flex items-center gap-2">
                  <span className="min-w-0 flex-1 truncate text-xs text-ink-2 dark:text-neutral-400">{c.subject ? `${c.subject} — ` : ''}{c.lastMessagePreview || 'No messages yet'}</span>
                  {c.unreadCount ? <span aria-label={`${c.unreadCount} unread`} className="rounded-full bg-accent px-1.5 text-[10px] font-semibold text-white">{c.unreadCount}</span> : null}
                </span>
                <span className="mt-1 flex flex-wrap items-center gap-1">
                  <ChannelBadge type={c.channel?.type} />
                  <SlaBadge conv={c} now={now} />
                  <SentimentBadge s={c.sentiment} />
                  <span className="text-[11px] text-ink-3">{c.assignee ? personName(c.assignee) : 'Unassigned'}</span>
                  {(c.tags || []).slice(0, 2).map((t) => <span key={t} className="rounded bg-canvas px-1 text-[10px] text-ink-2 dark:bg-neutral-800 dark:text-neutral-400">{t}</span>)}
                </span>
              </span>
            </button>
          </li>
        ))}
      </ul>
    </section>
  )
}
