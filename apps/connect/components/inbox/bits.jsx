'use client'

import { personName, slaBadge, parseMentions } from '../../lib/inbox'

export const Avatar = ({ name, size = 'h-9 w-9' }) => (
  <span className={`flex ${size} shrink-0 items-center justify-center rounded-full bg-emerald-100 text-xs font-semibold text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300`} aria-hidden="true">
    {String(name || '?').trim().slice(0, 2).toUpperCase()}
  </span>
)

const SLA_STYLE = {
  breached: 'bg-red-100 text-red-700 dark:bg-red-950 dark:text-red-300',
  due_soon: 'bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300',
  ok: 'bg-gray-100 text-gray-600 dark:bg-neutral-800 dark:text-neutral-400',
}
export function SlaBadge({ conv, now, long = false }) {
  const b = slaBadge(conv, now)
  if (!b) return null
  return (
    <span data-sla={b.state} className={`inline-flex items-center rounded-full px-2 py-0.5 text-[11px] font-medium ${SLA_STYLE[b.state]}`} title={b.label}>
      {long ? b.label : b.label.replace('First response', '1st reply').replace('Resolution', 'Resolve')}
    </span>
  )
}

export const Chip = ({ children, tone = 'gray' }) => (
  <span className={`inline-flex items-center rounded-full px-2 py-0.5 text-[11px] font-medium ${tone === 'green' ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300' : 'bg-gray-100 text-gray-600 dark:bg-neutral-800 dark:text-neutral-300'}`}>{children}</span>
)

export function NoteText({ text }) {
  return (
    <span className="whitespace-pre-wrap break-words">
      {parseMentions(text).map((p, i) => p.type === 'mention' ? <span key={i} className="rounded bg-emerald-100 px-1 font-medium text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300">@{p.value}</span> : <span key={i}>{p.value}</span>)}
    </span>
  )
}

const TICK = { queued: 'Queued', sent: '✓ Sent', delivered: '✓✓ Delivered', read: '✓✓ Read', failed: 'Failed' }
/** Only the real status from the API is shown (C5 advances it from the provider's delivery / read / failed callbacks). */
const bodyOf = (m) => m.body || (m.type === 'template' && m.template?.name ? `Template: ${m.template.name}` : m.type === 'media' && m.media?.kind ? `[${m.media.kind}]` : `[${m.type}]`)
export function MessageBubble({ m }) {
  const out = m.direction === 'outbound'
  return (
    <div className={`flex ${out ? 'justify-end' : 'justify-start'}`}>
      <div className={`max-w-[85%] rounded-2xl px-3 py-2 text-sm sm:max-w-[70%] ${out ? 'rounded-br-sm bg-emerald-600 text-white' : 'rounded-bl-sm bg-white text-gray-900 shadow-sm ring-1 ring-gray-200 dark:bg-neutral-800 dark:text-neutral-100 dark:ring-neutral-700'}`}>
        {m.email?.subject ? <p className="mb-0.5 break-words text-xs font-semibold opacity-80" data-testid="email-subject">{m.email.subject}</p> : null}
        <p className="whitespace-pre-wrap break-words">{bodyOf(m)}</p>
        <p className={`mt-1 flex items-center gap-1 text-[10px] ${out ? 'text-emerald-100' : 'text-gray-400'}`}>
          {out && m.sender === 'ai' ? <span className="rounded bg-white/25 px-1 font-semibold" data-testid="ai-badge">AI</span> : null}
          {out && m.sentBy ? <span>{personName(m.sentBy)} ·</span> : null}
          <time dateTime={m.sentAt || m.createdAt}>{new Date(m.sentAt || m.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</time>
          {out ? <span data-status={m.status}>· {TICK[m.status] || m.status}</span> : null}
        </p>
        {out && m.sender === 'ai' && m.aiMeta?.sources?.length ? <p className="mt-1 text-[10px] text-emerald-100">Sources: {m.aiMeta.sources.map((x) => x.title).join(', ')}</p> : null}
        {m.status === 'failed' && m.errorMessage ? <p className="mt-1 text-[11px] text-red-100">{m.errorMessage}</p> : null}
      </div>
    </div>
  )
}

/** C15: customer mood from the inbound-message check. Only shows for negative or urgent threads. */
export function SentimentBadge({ s }) {
  if (!s || (s.label !== 'negative' && !s.urgent && s.label !== 'positive')) return null
  const hot = s.label === 'negative' || s.urgent
  const text = s.urgent && s.label === 'negative' ? 'Upset · urgent' : s.urgent ? 'Urgent' : s.label === 'negative' ? 'Unhappy' : 'Happy'
  return (
    <span data-sentiment={s.label} className={`inline-flex items-center rounded-full px-2 py-0.5 text-[11px] font-medium ${hot ? 'bg-red-100 text-red-700 dark:bg-red-950 dark:text-red-300' : 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300'}`} title={s.reason || (s.reasons || []).join(', ') || undefined}>{text}</span>
  )
}
