'use client'

import { clsx } from 'clsx'
import { MessageSquare, Search } from 'lucide-react'
import { ListSkeleton } from '../../feedback'
import { Button } from '../Button'
import { EmptyState } from '../EmptyState'
import { InlineNotice } from '../InlineNotice'
import { Input } from '../Input'
import { SegmentedControl } from '../SegmentedControl'
import { Select } from '../Select'
import { RecordAvatar } from './RecordAvatar'
import { isMine, listStamp, personLabel, previewText } from './threads'

function Row({ conversation: c, kind, me, directory, active, index, onSelect }) {
  const author = isMine(c.latest, me) ? 'You' : personLabel(c.latest.actor, directory).split(' ')[0]
  return (
    <button
      type="button"
      onClick={onSelect}
      aria-current={active ? 'true' : undefined}
      style={{ '--i': index }}
      className={clsx(
        'relative flex w-full items-center gap-3 border-b border-line px-4 py-3.5 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-accent/40',
        active ? 'bg-canvas' : 'hover:bg-canvas/60'
      )}
    >
      {active ? <span aria-hidden className="absolute inset-y-0 left-0 w-[3px] bg-accent" /> : null}
      <RecordAvatar name={c.name} kind={kind} />
      <span className="min-w-0 flex-1">
        <span className="flex items-baseline justify-between gap-2">
          <span className={clsx('truncate text-sm text-ink', c.unread ? 'font-semibold' : 'font-medium')}>{c.name}</span>
          <time dateTime={c.latest.createdAt} className={clsx('shrink-0 text-[11px] tabular-nums', c.unread ? 'font-medium text-accent' : 'text-ink-3')}>
            {listStamp(c.latest.createdAt)}
          </time>
        </span>
        <span className="mt-0.5 flex items-center gap-2">
          <span className={clsx('min-w-0 flex-1 truncate text-[13px]', c.unread ? 'text-ink' : 'text-ink-2')}>
            {author}: {previewText(c.latest)}
          </span>
          {c.unread ? (
            <span aria-label={`${c.unread} unread`} className="grid h-[18px] min-w-[18px] shrink-0 place-items-center rounded-full bg-accent px-1 text-[10px] font-semibold tabular-nums text-white">
              {c.unread > 99 ? '99+' : c.unread}
            </span>
          ) : null}
        </span>
      </span>
    </button>
  )
}

export function ConversationList({ kinds, conversations, total, unreadTotal, loading, error, onRetry, filters, setFilters, activeKey, onSelect, me, directory, hasOlder, loadingOlder, onOlder, emptyDescription }) {
  const filtered = Boolean(filters.search.trim() || filters.type || filters.view !== 'all')
  return (
    <section aria-label="Conversations" className="flex h-full min-h-0 flex-col">
      <div className="shrink-0 space-y-3 border-b border-line p-4">
        <div className="flex items-center gap-2">
          <Input
            icon={Search}
            type="search"
            aria-label="Search conversations"
            placeholder="Search"
            value={filters.search}
            onChange={(e) => setFilters({ ...filters, search: e.target.value })}
          />
          <Select
            aria-label="Record type"
            containerClassName="w-[6.75rem] shrink-0"
            value={filters.type}
            onChange={(type) => setFilters({ ...filters, type: type || '' })}
            allowEmpty
            placeholder="All types"
            options={Object.entries(kinds).map(([value, k]) => ({ value, label: k.plural }))}
          />
        </div>
        <SegmentedControl
          aria-label="Show"
          value={filters.view}
          onChange={(view) => setFilters({ ...filters, view })}
          options={[
            { value: 'all', label: 'All' },
            { value: 'unread', label: 'Unread', count: unreadTotal || null },
            { value: 'mentions', label: 'Mentions' },
          ]}
        />
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto">
        {loading ? (
          <ListSkeleton rows={7} className="p-4" label="Loading conversations" />
        ) : error ? (
          <div className="space-y-3 p-4">
            <InlineNotice tone="error">{error}</InlineNotice>
            <Button variant="secondary" size="sm" onClick={onRetry}>Try again</Button>
          </div>
        ) : conversations.length ? (
          <div className="fudge-rows" data-entering>
            {conversations.map((c, i) => (
              <Row key={c.key} conversation={c} kind={kinds[c.type]} me={me} directory={directory} active={c.key === activeKey} index={Math.min(i, 10)} onSelect={() => onSelect(c)} />
            ))}
          </div>
        ) : (
          <EmptyState
            icon={MessageSquare}
            title={!total ? 'No conversations yet' : filters.view === 'unread' && !filters.search && !filters.type ? 'You’re all caught up' : 'Nothing matches'}
            description={!total ? emptyDescription : undefined}
            action={
              total && filtered ? (
                <Button variant="secondary" size="sm" onClick={() => setFilters({ search: '', view: 'all', type: '' })}>Show all</Button>
              ) : undefined
            }
          />
        )}
        {!loading && !error && hasOlder ? (
          <div className="p-3 text-center">
            <Button variant="ghost" size="sm" loading={loadingOlder} onClick={onOlder}>Load older</Button>
          </div>
        ) : null}
      </div>
    </section>
  )
}
