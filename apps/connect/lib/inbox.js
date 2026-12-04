// Pure inbox helpers (filters, role visibility, SLA display, canned matching, @mentions, live updates).
import { connectCan } from './roles.js'

export const STATUS_OPTIONS = ['open', 'pending', 'resolved']

/** Agents see their own and unassigned conversations; Manager / Admin / Owner see all. Mirrors the server. */
export function canSeeConversation(role, userId, conv) {
  if (role && role !== 'agent') return true
  const a = conv?.assignee?.id ?? null
  return a === null || a === userId
}
export const scopesFor = () => ['mine', 'unassigned', 'all']
export const canManageSettings = (role) => connectCan(role, 'settings')
export const canManageCanned = (role) => connectCan(role, 'templates')

/** Does a conversation belong in the list for these filters? (used to apply live events locally) */
export function matchesFilters(conv, { scope = 'all', channel, status, tag, search } = {}, userId) {
  if (scope === 'mine' && conv.assignee?.id !== userId) return false
  if (scope === 'unassigned' && conv.assignee) return false
  if (channel && String(conv.channel?.id) !== String(channel)) return false
  if (status && conv.status !== status) return false
  if (tag && !(conv.tags || []).includes(String(tag).toLowerCase())) return false
  if (search) {
    const s = String(search).toLowerCase()
    const hay = [conv.contact?.firstName, conv.contact?.lastName, conv.contact?.phone, conv.contact?.email, conv.lastMessagePreview]
    if (!hay.some((v) => String(v || '').toLowerCase().includes(s))) return false
  }
  return true
}

/** Insert / update / remove a conversation from the list after a live event, newest message first. */
export function upsertConversation(list, conv, filters, userId, role) {
  const rest = list.filter((c) => c.id !== conv.id)
  if (!matchesFilters(conv, filters, userId) || !canSeeConversation(role, userId, conv)) return rest
  return [conv, ...rest].sort((a, b) => new Date(b.lastMessageAt || b.createdAt) - new Date(a.lastMessageAt || a.createdAt))
}

export function contactName(c) {
  if (!c) return 'Unknown'
  const last = c.lastName && c.lastName !== '-' ? c.lastName : ''
  return [c.firstName, last].filter(Boolean).join(' ') || c.phone || c.email || 'Unknown'
}
export const personName = (u) => (u ? [u.firstName, u.lastName].filter(Boolean).join(' ') || u.username || u.email : '')

// ---- SLA (client mirror of the server rules so countdowns tick without refetching) ----
const DUE_SOON_MS = 5 * 60 * 1000
export function slaTimer(dueAt, doneAt, now = new Date()) {
  if (!dueAt) return { dueAt: null, state: 'none' }
  const due = new Date(dueAt).getTime()
  if (doneAt) return { dueAt, state: new Date(doneAt).getTime() <= due ? 'met' : 'breached' }
  if (now.getTime() > due) return { dueAt, state: 'breached' }
  return { dueAt, state: due - now.getTime() <= DUE_SOON_MS ? 'due_soon' : 'ok' }
}
export function formatDuration(ms) {
  const m = Math.round(Math.abs(ms) / 60000)
  if (m < 1) return '<1m'
  if (m < 60) return `${m}m`
  const h = Math.floor(m / 60)
  return m % 60 && h < 10 ? `${h}h ${m % 60}m` : `${h}h`
}
/** The most urgent running timer for a conversation, for the list badge. null when nothing is running. */
export function slaBadge(conv, now = new Date()) {
  if (!conv || conv.status === 'resolved') return null
  const fr = slaTimer(conv.firstResponseDueAt, conv.firstRespondedAt, now)
  const rs = slaTimer(conv.resolutionDueAt, conv.resolvedAt, now)
  const pick = fr.state === 'breached' || (fr.state !== 'met' && fr.state !== 'none') ? { kind: 'First response', t: fr } : rs.state !== 'none' ? { kind: 'Resolution', t: rs } : null
  const worst = rs.state === 'breached' && !(fr.state === 'breached') ? { kind: 'Resolution', t: rs } : pick
  if (!worst || worst.t.state === 'none' || worst.t.state === 'met') return null
  const left = new Date(worst.t.dueAt).getTime() - now.getTime()
  return { kind: worst.kind, state: worst.t.state, label: worst.t.state === 'breached' ? `${worst.kind} overdue ${formatDuration(left)}` : `${worst.kind} in ${formatDuration(left)}` }
}

// ---- canned replies: typing "/sh" at the start of the composer ----
export function cannedQuery(text) {
  const m = /^\/([a-z0-9_-]*)$/i.exec(text || '')
  return m ? m[1].toLowerCase() : null
}
export function matchCanned(list, query) {
  if (query === null || query === undefined) return []
  return list.filter((r) => r.shortcut.startsWith(query) || (r.title || '').toLowerCase().startsWith(query)).slice(0, 6)
}

// ---- @mentions: stored as @[Name](user:ID), the platform token ----
export const mentionToken = (u) => `@[${personName(u)}](user:${u.id})`
export function mentionQuery(text, caret = text.length) {
  const m = /(?:^|\s)@([\w.-]*)$/.exec(text.slice(0, caret))
  return m ? m[1].toLowerCase() : null
}
export function insertMention(text, caret, user) {
  const before = text.slice(0, caret).replace(/@[\w.-]*$/, '')
  return { text: `${before}${mentionToken(user)} ${text.slice(caret)}`, caret: before.length + mentionToken(user).length + 1 }
}
/** Split note text into plain / mention parts for rendering. */
export function parseMentions(text) {
  const out = []
  const re = /@\[([^\]]+)\]\(user:(\d+)\)/g
  let last = 0
  let m
  while ((m = re.exec(text))) {
    if (m.index > last) out.push({ type: 'text', value: text.slice(last, m.index) })
    out.push({ type: 'mention', value: m[1], userId: Number(m[2]) })
    last = re.lastIndex
  }
  if (last < text.length) out.push({ type: 'text', value: text.slice(last) })
  return out
}

/** Keyboard shortcuts; ignored while typing in a field. Returns an action name or null. */
export function shortcutFor(e) {
  if (e.metaKey || e.ctrlKey || e.altKey) return null
  const t = e.target
  const typing = t && (t.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(t.tagName))
  if (typing) return null
  return { j: 'next', k: 'prev', e: 'resolve', a: 'assign', '/': 'canned', Escape: 'close' }[e.key] || null
}

export function presenceOthers(users, myId) {
  const others = (users || []).filter((u) => u.userId !== myId)
  return { typing: others.filter((u) => u.mode === 'typing'), viewing: others.filter((u) => u.mode === 'viewing') }
}
