import { mentionUserLabel, parseChatMessageParts } from '../../utils/chatMentions'

/** Pure helpers for ThreadsInbox: comment activities in, conversations out. */

export const commentText = (msg) => msg?.meta?.comment || ''

export const commentFiles = (msg) => (Array.isArray(msg?.meta?.attachments) ? msg.meta.attachments.filter(Boolean) : [])

const at = (iso) => new Date(iso || 0).getTime() || 0

const isMine = (msg, me) => me != null && msg?.actor?.id != null && String(msg.actor.id) === String(me)

export { isMine }

/** Full name from the team list when we have it, else what the comment carries. */
export function personLabel(actor, directory) {
  if (!actor) return 'Someone'
  return mentionUserLabel((actor.id != null && directory?.get(String(actor.id))) || actor) || 'Someone'
}

export function initials(name) {
  const parts = String(name || '').replace(/[^\p{L}\p{N}\s]/gu, ' ').trim().split(/\s+/)
  return ((parts[0]?.[0] || '?') + (parts[1]?.[0] || '')).toUpperCase()
}

/** One line of plain text: mentions as @Name, no line breaks. */
export function previewText(msg) {
  const text = parseChatMessageParts(commentText(msg))
    .map((p) => (p.type === 'mention' ? `@${p.label}` : p.value))
    .join('')
    .replace(/\s+/g, ' ')
    .trim()
  return text || (commentFiles(msg).length ? 'Sent a file' : '')
}

/** The record's name only reaches us inside the summary: `Asha commented on deal "Website"`. */
function recordName(summary) {
  const match = String(summary || '').match(/"(.+)"/)
  return match ? match[1] : ''
}

const mentions = (msg, me) => me != null && commentText(msg).includes(`(user:${me})`)

/**
 * Newest first. `seen` holds when each conversation was last opened; `seen.since` is when this
 * person first used the page, so old comments do not all arrive as unread.
 */
export function toConversations(comments, { kinds, me, seen }) {
  const map = new Map()
  for (const c of comments) {
    if (!kinds[c.subjectType]) continue
    const key = `${c.subjectType}:${c.subjectId}`
    let t = map.get(key)
    if (!t) {
      t = { key, type: c.subjectType, id: c.subjectId, name: '', latest: c, unread: 0, mentioned: false, people: new Map() }
      map.set(key, t)
    }
    if (at(c.createdAt) > at(t.latest.createdAt)) t.latest = c
    if (at(c.createdAt) > Math.max(at(seen.since), at(seen[key])) && !isMine(c, me)) t.unread += 1
    if (mentions(c, me)) t.mentioned = true
    if (c.actor) t.people.set(String(c.actor.id ?? c.actor.username), c.actor)
  }
  for (const t of map.values()) t.name = recordName(t.latest.summary) || `${kinds[t.type].label} #${t.id}`
  return [...map.values()].sort((a, b) => at(b.latest.createdAt) - at(a.latest.createdAt))
}

/** Merge pages of comments, newest first, without repeats. */
export function mergeComments(...lists) {
  const byId = new Map()
  for (const c of lists.flat()) if (c?.id != null) byId.set(c.id, c)
  return [...byId.values()].sort((a, b) => at(b.createdAt) - at(a.createdAt))
}

const RUN_GAP = 5 * 60 * 1000

/** Days, each holding runs of messages sent by one person in one go. */
export function toDays(messages, { me, newSince }) {
  const days = []
  let marked = false
  for (const msg of messages) {
    const label = dayLabel(msg.createdAt)
    let day = days[days.length - 1]
    if (day?.label !== label) {
      day = { label, runs: [] }
      days.push(day)
    }
    const firstNew = !marked && newSince > 0 && at(msg.createdAt) > newSince && !isMine(msg, me)
    if (firstNew) marked = true
    const run = day.runs[day.runs.length - 1]
    const last = run?.messages[run.messages.length - 1]
    const sameRun = last && !firstNew && String(last.actor?.id ?? last.actor?.username) === String(msg.actor?.id ?? msg.actor?.username) && at(msg.createdAt) - at(last.createdAt) < RUN_GAP
    if (sameRun) run.messages.push(msg)
    else day.runs.push({ key: msg.id, actor: msg.actor, mine: isMine(msg, me), firstNew, messages: [msg] })
  }
  return days
}

const midnight = (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime()

const daysAgo = (iso) => Math.round((midnight(new Date()) - midnight(new Date(iso))) / 864e5)

export function clock(iso) {
  return iso ? new Date(iso).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' }) : ''
}

export function dayLabel(iso) {
  const ago = daysAgo(iso)
  if (ago === 0) return 'Today'
  if (ago === 1) return 'Yesterday'
  const d = new Date(iso)
  return d.toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short', ...(d.getFullYear() !== new Date().getFullYear() && { year: 'numeric' }) })
}

/** Short stamp for the list: a time today, then Yesterday, a weekday, then a date. */
export function listStamp(iso) {
  if (!iso) return ''
  const ago = daysAgo(iso)
  if (ago === 0) return clock(iso)
  if (ago === 1) return 'Yesterday'
  if (ago < 7) return new Date(iso).toLocaleDateString('en-IN', { weekday: 'short' })
  return new Date(iso).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })
}
