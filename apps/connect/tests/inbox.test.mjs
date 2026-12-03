import test from 'node:test'
import assert from 'node:assert/strict'
import * as L from '../lib/inbox.js'
import { createSseParser, backoffMs } from '../lib/sse.js'

const conv = (o = {}) => ({ id: 1, status: 'open', tags: ['vip'], assignee: null, channel: { id: 7 }, contact: { firstName: 'Priya', lastName: 'Shah', phone: '+919876543210' }, lastMessagePreview: 'Where is my order', lastMessageAt: '2026-01-01T10:00:00Z', ...o })

test('role visibility: agents see mine + unassigned; managers see all', () => {
  assert.equal(L.canSeeConversation('agent', 5, conv()), true)
  assert.equal(L.canSeeConversation('agent', 5, conv({ assignee: { id: 5 } })), true)
  assert.equal(L.canSeeConversation('agent', 5, conv({ assignee: { id: 6 } })), false)
  for (const r of ['manager', 'admin', 'owner']) assert.equal(L.canSeeConversation(r, 5, conv({ assignee: { id: 6 } })), true)
})

test('filters: scope, channel, status, tag, search', () => {
  const c = conv({ assignee: { id: 5 } })
  assert.equal(L.matchesFilters(c, { scope: 'mine' }, 5), true)
  assert.equal(L.matchesFilters(c, { scope: 'mine' }, 6), false)
  assert.equal(L.matchesFilters(c, { scope: 'unassigned' }, 5), false)
  assert.equal(L.matchesFilters(c, { channel: '7' }, 5), true)
  assert.equal(L.matchesFilters(c, { channel: '8' }, 5), false)
  assert.equal(L.matchesFilters(c, { status: 'resolved' }, 5), false)
  assert.equal(L.matchesFilters(c, { tag: 'VIP' }, 5), true)
  assert.equal(L.matchesFilters(c, { search: 'order' }, 5), true)
  assert.equal(L.matchesFilters(c, { search: 'zzz' }, 5), false)
})

test('live upsert: newest first, drops threads that leave the filter or the role', () => {
  const a = conv({ id: 1, lastMessageAt: '2026-01-01T10:00:00Z' })
  const b = conv({ id: 2, lastMessageAt: '2026-01-01T11:00:00Z' })
  let list = L.upsertConversation([a], b, {}, 5, 'agent')
  assert.deepEqual(list.map((c) => c.id), [2, 1])
  list = L.upsertConversation(list, { ...a, lastMessageAt: '2026-01-01T12:00:00Z' }, {}, 5, 'agent')
  assert.deepEqual(list.map((c) => c.id), [1, 2])
  list = L.upsertConversation(list, { ...b, assignee: { id: 9 } }, {}, 5, 'agent')
  assert.deepEqual(list.map((c) => c.id), [1], 'taken by someone else: leaves an agent’s list')
  list = L.upsertConversation(list, { ...a, status: 'resolved' }, { status: 'open' }, 5, 'agent')
  assert.deepEqual(list, [])
})

test('SLA badge: overdue is flagged, resolved and answered threads show nothing', () => {
  const now = new Date('2026-01-01T10:00:00Z')
  const at = (m) => new Date(now.getTime() + m * 60000).toISOString()
  assert.equal(L.slaBadge(conv({ firstResponseDueAt: at(-12) }), now).state, 'breached')
  assert.match(L.slaBadge(conv({ firstResponseDueAt: at(-12) }), now).label, /First response overdue 12m/)
  assert.equal(L.slaBadge(conv({ firstResponseDueAt: at(3) }), now).state, 'due_soon')
  assert.equal(L.slaBadge(conv({ firstResponseDueAt: at(40) }), now).state, 'ok')
  assert.equal(L.slaBadge(conv({ status: 'resolved', firstResponseDueAt: at(-5) }), now), null)
  const answered = conv({ firstResponseDueAt: at(-5), firstRespondedAt: at(-8), resolutionDueAt: at(90) })
  assert.equal(L.slaBadge(answered, now).kind, 'Resolution', 'moves on to the resolution timer')
  assert.equal(L.formatDuration(90 * 60000), '1h 30m')
})

test('canned replies: /shortcut at the start of the composer', () => {
  const list = [{ shortcut: 'hello', title: 'Greeting' }, { shortcut: 'hours', title: 'Opening hours' }, { shortcut: 'thanks', title: 'Thank you' }]
  assert.equal(L.cannedQuery('/he'), 'he')
  assert.equal(L.cannedQuery('/'), '')
  assert.equal(L.cannedQuery('hi /he'), null)
  assert.equal(L.cannedQuery('/he llo'), null)
  assert.deepEqual(L.matchCanned(list, 'h').map((r) => r.shortcut), ['hello', 'hours'])
  assert.deepEqual(L.matchCanned(list, 'than').map((r) => r.shortcut), ['thanks'])
  assert.deepEqual(L.matchCanned(list, null), [])
})

test('@mentions: query, insert token, render parts', () => {
  assert.equal(L.mentionQuery('ping @sa'), 'sa')
  assert.equal(L.mentionQuery('mail a@b'), null)
  const r = L.insertMention('ping @sa', 8, { id: 4, firstName: 'Sam', lastName: 'Lee' })
  assert.equal(r.text, 'ping @[Sam Lee](user:4) ')
  assert.deepEqual(L.parseMentions('hi @[Sam Lee](user:4) ok'), [{ type: 'text', value: 'hi ' }, { type: 'mention', value: 'Sam Lee', userId: 4 }, { type: 'text', value: ' ok' }])
})

test('keyboard shortcuts ignored while typing or with modifiers', () => {
  assert.equal(L.shortcutFor({ key: 'j', target: { tagName: 'DIV' } }), 'next')
  assert.equal(L.shortcutFor({ key: 'e', target: { tagName: 'BODY' } }), 'resolve')
  assert.equal(L.shortcutFor({ key: '/', target: { tagName: 'BODY' } }), 'canned')
  assert.equal(L.shortcutFor({ key: 'j', target: { tagName: 'TEXTAREA' } }), null)
  assert.equal(L.shortcutFor({ key: 'j', ctrlKey: true, target: { tagName: 'DIV' } }), null)
})

test('presence: colleagues only', () => {
  const p = L.presenceOthers([{ userId: 1, mode: 'typing' }, { userId: 2, mode: 'typing' }, { userId: 3, mode: 'viewing' }], 1)
  assert.deepEqual(p.typing.map((u) => u.userId), [2])
  assert.deepEqual(p.viewing.map((u) => u.userId), [3])
})

test('SSE parser handles split chunks, pings and reconnect backoff', () => {
  const got = []
  const feed = createSseParser((e) => got.push(e))
  feed('event: ready\ndata: {"orgId":1}\n\n: pi')
  feed('ng\n\nevent: message.created\nda')
  feed('ta: {"conversationId":4}\n\n')
  assert.deepEqual(got, [{ event: 'ready', data: { orgId: 1 } }, { event: 'message.created', data: { conversationId: 4 } }])
  assert.equal(backoffMs(0), 1000)
  assert.equal(backoffMs(3), 8000)
  assert.ok(backoffMs(20) <= 30000)
})
