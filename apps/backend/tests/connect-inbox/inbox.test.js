'use strict';

/**
 * Connect C6 inbox: role scoping, no double replies, notes + mentions, canned replies, SLA, round-robin,
 * presence, unread counts, side panel. Real Strapi on a throwaway SQLite DB.
 *   npm run test:connect-inbox   (from apps/backend)
 */
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');

const DB_REL = `.tmp/test-connect-inbox-${process.pid}-${Date.now()}.db`;
const DB_PATH = path.join(__dirname, '..', '..', DB_REL);
const rand = () => crypto.randomBytes(16).toString('base64');
const TEST_KEY = crypto.randomBytes(32).toString('base64');
Object.assign(process.env, {
  NODE_ENV: 'test', PLATFORM_MODE: 'saas', DATABASE_CLIENT: 'sqlite', DATABASE_FILENAME: DB_REL,
  JWT_SECRET: rand(), ADMIN_JWT_SECRET: rand(), API_TOKEN_SALT: rand(), TRANSFER_TOKEN_SALT: rand(), ENCRYPTION_KEY: rand(),
  APP_KEYS: [rand(), rand()].join(','), CACHE_API_ENABLED: 'false', CONNECT_CREDENTIALS_KEY: TEST_KEY,
});
delete process.env.REDIS_URL;

let app;
let base;
const ids = {};
const realLog = console.log;
if (!process.env.TEST_VERBOSE) console.log = () => {};

async function api(method, url, { token, body, org } = {}) {
  const res = await fetch(`${base}/api${url}`, {
    method,
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}), ...(org ? { 'X-Organization-Id': String(org) } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  let json = null;
  try { json = await res.json(); } catch { /* empty */ }
  return { status: res.status, body: json };
}
const create = (uid, data) => app.entityService.create(uid, { data });
const asA = (m, u, b) => api(m, u, { token: ids.jwtA, org: ids.orgA, body: b });
const asB = (m, u, b) => api(m, u, { token: ids.jwtB, org: ids.orgB, body: b });
const inbox = () => require('../../src/utils/connect-inbox');


const ext = () => require('../../src/utils/connect-inbox-ext');
const as = (k, m, u, b) => api(m, u, { token: ids[`jwt${k}`], org: ids.org, body: b });
let seq = 0;
const ingest = (phone, text = 'hello', extra = {}) =>
  inbox().ingestInboundMessage({ org: ids.org, channel: { id: ids.ch }, externalContactId: phone, message: { body: text, providerMessageId: `pm-${++seq}`, profileName: extra.name || `Cust ${phone.slice(-4)}`, ...extra } });

before(async () => {
  const { createStrapi, compileStrapi } = require('@strapi/strapi');
  app = await createStrapi(await compileStrapi()).load();
  app.server.mount();
  await new Promise((r) => app.server.httpServer.listen(0, '127.0.0.1', r));
  base = `http://127.0.0.1:${app.server.httpServer.address().port}`;
  const { addMember } = require('../../src/utils/saas-org');
  let [connectApp] = await app.entityService.findMany('api::app.app', { filters: { slug: 'connect' }, limit: 1 });
  if (!connectApp) connectApp = await create('api::app.app', { name: 'Connect', slug: 'connect' });
  const user = async (name) =>
    app.plugin('users-permissions').service('user').add({ username: `${name}${Date.now()}`, email: `${name.toLowerCase()}@inbox.test`, firstName: name, password: 'Passw0rd!x', confirmed: true, provider: 'local' });
  const mkOrg = async (key) => {
    const org = await create('api::organization.organization', { name: `Org ${key}`, slug: `ib-${key}-${Date.now()}` });
    await create('api::subscription.subscription', { organization: org.id, app: connectApp.id, status: 'active', planCode: 'free', startDate: new Date() });
    return org.id;
  };
  ids.org = await mkOrg('a');
  ids.orgOther = await mkOrg('b');
  for (const [key, role] of [['Admin', 'Admin'], ['Mgr', 'Manager'], ['A1', 'Member'], ['A2', 'Member'], ['A3', 'Member']]) {
    const u = await user(key);
    ids[`user${key}`] = u.id;
    await addMember(app, { orgId: ids.org, userId: u.id, role });
    ids[`jwt${key}`] = app.plugin('users-permissions').service('jwt').issue({ id: u.id });
  }
  const other = await user('Other');
  await addMember(app, { orgId: ids.orgOther, userId: other.id, role: 'Admin' });
  ids.jwtOther = app.plugin('users-permissions').service('jwt').issue({ id: other.id });
  ids.ch = (await create('api::connect.channel', { name: 'WA', type: 'whatsapp', provider: 'none', externalId: '919000000010', status: 'active', organization: ids.org })).id;
});

after(async () => {
  console.log = realLog;
  if (app) await app.destroy();
  for (const s of ['', '-journal', '-wal', '-shm']) fs.rmSync(DB_PATH + s, { force: true });
});

test('pure: SLA states, round-robin order, canned variables', () => {
  const E = ext();
  const now = new Date('2026-01-01T10:00:00Z');
  const at = (min) => new Date(now.getTime() + min * 60000);
  assert.equal(E.slaTimer(at(30), null, now).state, 'ok');
  assert.equal(E.slaTimer(at(3), null, now).state, 'due_soon');
  assert.equal(E.slaTimer(at(-1), null, now).state, 'breached');
  assert.equal(E.slaTimer(at(10), at(5), now).state, 'met');
  assert.equal(E.slaTimer(at(10), at(12), now).state, 'breached', 'answered late is still a breach');
  assert.equal(E.slaTimer(null, null, now).state, 'none');
  assert.equal(E.slaView({ firstResponseDueAt: at(-1), resolutionDueAt: at(60) }, now).breached, true);
  assert.equal(E.pickRoundRobin([3, 1, 2], null), 1);
  assert.equal(E.pickRoundRobin([3, 1, 2], 1), 2);
  assert.equal(E.pickRoundRobin([3, 1, 2], 3), 1, 'wraps around');
  assert.equal(E.pickRoundRobin([], 1), null);
  assert.equal(E.renderCanned('Hi {{contact.firstName}}, I am {{ agent.name }} {{unknown.x}}', { contact: { firstName: 'Priya' }, agent: { firstName: 'Sam', lastName: 'Lee' } }), 'Hi Priya, I am Sam Lee {{unknown.x}}');
});

test('roles: agents see mine + unassigned only; managers and admins see all', async () => {
  const c1 = (await ingest('9811100001')).conversation;
  const c2 = (await ingest('9811100002')).conversation;
  const c3 = (await ingest('9811100003')).conversation;
  ids.c1 = c1.id; ids.c2 = c2.id; ids.c3 = c3.id;
  assert.equal((await as('Admin', 'PUT', `/conversations/${c2.id}/assign`, { userId: ids.userA1 })).status, 200);
  assert.equal((await as('Admin', 'PUT', `/conversations/${c3.id}/assign`, { userId: ids.userA2 })).status, 200);
  const idsOf = (r) => r.body.data.map((c) => c.id).sort();
  assert.deepEqual(idsOf(await as('A1', 'GET', '/conversations')), [c1.id, c2.id].sort(), 'agent: mine + unassigned');
  assert.deepEqual(idsOf(await as('A2', 'GET', '/conversations')), [c1.id, c3.id].sort());
  assert.equal((await as('Mgr', 'GET', '/conversations')).body.data.length, 3);
  assert.equal((await as('Admin', 'GET', '/conversations')).body.data.length, 3);
  assert.equal((await as('A1', 'GET', `/conversations/${c3.id}`)).status, 404, "agent can't open another agent's thread");
  assert.equal((await as('A1', 'GET', `/conversations/${c3.id}/messages`)).status, 404);
  assert.equal((await as('A1', 'POST', `/inbox/conversations/${c3.id}/notes`, { body: 'x' })).status, 404);
  assert.equal((await as('Mgr', 'GET', `/conversations/${c3.id}`)).status, 200);
  const mine = await as('A1', 'GET', '/conversations?scope=mine');
  assert.deepEqual(idsOf(mine), [c2.id]);
});

test('acceptance: three agents on one number never double-reply', async () => {
  const c = (await ingest('9811100004')).conversation;
  const results = await Promise.all(['A1', 'A2', 'A3'].map((k) => as(k, 'POST', `/conversations/${c.id}/messages`, { body: `reply from ${k}` })));
  const ok = results.filter((r) => r.status === 201);
  const conflict = results.filter((r) => r.status === 409);
  assert.equal(ok.length, 1, 'exactly one agent wins the claim');
  assert.equal(conflict.length, 2, 'the others are told who has it');
  assert.ok(conflict[0].body.error.message.startsWith('Already being handled by'));
  assert.ok(conflict[0].body.error.details.assignee.id);
  const msgs = await app.db.query('api::connect.message').findMany({ where: { conversation: c.id, direction: 'outbound' } });
  assert.equal(msgs.length, 1);
  assert.equal(msgs[0].status, 'queued', 'queued, never faked as sent');
  const winner = ['A1', 'A2', 'A3'][results.findIndex((r) => r.status === 201)];
  const again = await as(winner, 'POST', `/conversations/${c.id}/messages`, { body: 'follow-up' });
  assert.equal(again.status, 201, 'the owner can keep replying');
  const loser = ['A1', 'A2', 'A3'].find((k) => k !== winner);
  assert.equal((await as(loser, 'POST', `/conversations/${c.id}/messages`, { body: 'x' })).status, 409, 'still refused after the claim');
  assert.equal((await as(loser, 'GET', `/conversations/${c.id}`)).status, 404, 'and cannot open it');
  assert.equal((await as('Mgr', 'POST', `/conversations/${c.id}/messages`, { body: 'manager step-in' })).status, 201, 'managers may step in');
  const conv = await as('Admin', 'GET', `/conversations/${c.id}`);
  assert.ok(conv.body.data.firstRespondedAt, 'first response recorded');
  assert.equal(conv.body.data.sla.firstResponse.state, 'met');
});

test('notes: @mentions notify active members only, never the author; org isolated', async () => {
  const c = (await ingest('9811100005')).conversation;
  const tok = (id, n) => `@[${n}](user:${id})`;
  const text = `Please check ${tok(ids.userA2, 'A2')} and ${tok(ids.userA1, 'A1')} and ${tok(99999, 'Ghost')}`;
  const res = await as('A1', 'POST', `/inbox/conversations/${c.id}/notes`, { body: text });
  assert.equal(res.status, 201, JSON.stringify(res.body));
  assert.deepEqual(res.body.data.mentions.sort(), [ids.userA1, ids.userA2].sort());
  const notes = await app.db.query('api::notification.notification').findMany({ where: { organization: ids.org, type: 'mention' }, populate: { user: true } });
  assert.deepEqual(notes.map((n) => n.user.id), [ids.userA2], 'only A2: not the author, not a non-member');
  assert.equal((await as('A1', 'POST', `/inbox/conversations/${c.id}/notes`, { body: '  ' })).status, 400);
  const list = await as('A1', 'GET', `/inbox/conversations/${c.id}/notes`);
  assert.equal(list.body.data.length, 1);
  const msgs = await app.db.query('api::connect.message').count({ where: { conversation: c.id } });
  assert.equal(msgs, 1, 'a note is never a customer message');
  const other = await api('GET', `/inbox/conversations/${c.id}/notes`, { token: ids.jwtOther, org: ids.orgOther });
  assert.equal(other.status, 404, 'other org cannot read it');
});

test('canned replies: manager+ manage, everyone reads, unique /shortcut, variables render', async () => {
  assert.equal((await as('A1', 'POST', '/inbox/canned', { shortcut: 'hello', body: 'Hi' })).status, 403, 'agents cannot create');
  const created = await as('Mgr', 'POST', '/inbox/canned', { shortcut: '/Hello', body: 'Hi {{contact.firstName}}, this is {{agent.firstName}}.' });
  assert.equal(created.status, 201, JSON.stringify(created.body));
  assert.equal(created.body.data.shortcut, 'hello');
  assert.equal((await as('Mgr', 'POST', '/inbox/canned', { shortcut: 'hello', body: 'dup' })).status, 400);
  assert.equal((await as('Mgr', 'POST', '/inbox/canned', { shortcut: 'no spaces', body: 'x' })).status, 400);
  assert.equal((await as('A3', 'GET', '/inbox/canned')).body.data.length, 1);
  assert.equal((await api('GET', '/inbox/canned', { token: ids.jwtOther, org: ids.orgOther })).body.data.length, 0, 'org scoped');
  const c = (await ingest('9811100006', 'hi', { name: 'Priya Shah' })).conversation;
  const r = await as('A1', 'POST', `/inbox/conversations/${c.id}/render-canned`, { body: created.body.data.body });
  assert.equal(r.body.data.body, 'Hi Priya, this is A1.');
  assert.equal((await as('Mgr', 'PUT', `/inbox/canned/${created.body.data.id}`, { body: 'Updated' })).body.data.body, 'Updated');
  assert.equal((await as('A1', 'DELETE', `/inbox/canned/${created.body.data.id}`)).status, 403);
  assert.equal((await as('Mgr', 'DELETE', `/inbox/canned/${created.body.data.id}`)).status, 200);
});

test('SLA: due dates on new conversations, breach computed server side, resolve stops the clock', async () => {
  assert.equal((await as('A1', 'PUT', '/inbox/settings', { firstResponseMinutes: 30 })).status, 403, 'agents cannot change settings');
  const set = await as('Admin', 'PUT', '/inbox/settings', { firstResponseMinutes: 30, resolutionMinutes: 120 });
  assert.equal(set.body.data.firstResponseMinutes, 30);
  const c = (await ingest('9811100007')).conversation;
  const got = (await as('Admin', 'GET', `/conversations/${c.id}`)).body.data;
  const span = (a, b) => Math.round((new Date(a) - new Date(b)) / 60000);
  assert.equal(span(got.firstResponseDueAt, got.createdAt), 30);
  assert.equal(span(got.resolutionDueAt, got.createdAt), 120);
  assert.equal(got.sla.firstResponse.state, 'ok');
  assert.equal(got.sla.breached, false);
  await app.db.query('api::connect.conversation').update({ where: { id: c.id }, data: { firstResponseDueAt: new Date(Date.now() - 60000) } });
  const late = (await as('Admin', 'GET', `/conversations/${c.id}`)).body.data;
  assert.equal(late.sla.firstResponse.state, 'breached');
  assert.equal(late.sla.breached, true);
  const cnt = (await as('Admin', 'GET', '/inbox/counts')).body.data;
  assert.ok(cnt.breached >= 1);
  const res = await as('Admin', 'PUT', `/conversations/${c.id}/status`, { status: 'resolved' });
  assert.ok(res.body.data.resolvedAt);
  assert.equal(res.body.data.sla.resolution.state, 'met');
  const reopened = await as('Admin', 'PUT', `/conversations/${c.id}/status`, { status: 'open' });
  assert.equal(reopened.body.data.resolvedAt, null);
});

test('round-robin auto-assign (org setting) cycles through active members; off by default', async () => {
  const off = (await ingest('9811100008')).conversation;
  assert.equal((await app.db.query('api::connect.conversation').findOne({ where: { id: off.id }, populate: { assignee: true } })).assignee, null);
  const pool = [ids.userA1, ids.userA2, ids.userA3];
  const set = await as('Admin', 'PUT', '/inbox/settings', { autoAssign: true, pool });
  assert.equal(set.body.data.autoAssign, true);
  const got = [];
  for (let i = 0; i < 4; i++) {
    const c = (await ingest(`98111001${10 + i}`)).conversation;
    got.push((await app.db.query('api::connect.conversation').findOne({ where: { id: c.id }, populate: { assignee: true } })).assignee.id);
  }
  const sorted = [...pool].sort((a, b) => a - b);
  const first = sorted.indexOf(got[0]);
  assert.deepEqual(got, [0, 1, 2, 3].map((i) => sorted[(first + i) % 3]), 'strict rotation');
  assert.equal(new Set(got.slice(0, 3)).size, 3, 'everyone gets one before anyone gets two');
  await as('Admin', 'PUT', '/inbox/settings', { autoAssign: false });
});

test('presence: viewing / typing shows to colleagues, expires, validates mode', async () => {
  const c = (await ingest('9811100020')).conversation;
  assert.equal((await as('A1', 'POST', `/inbox/conversations/${c.id}/presence`, { mode: 'viewing' })).status, 200);
  const t = await as('A2', 'POST', `/inbox/conversations/${c.id}/presence`, { mode: 'typing' });
  assert.deepEqual(t.body.data.users.map((u) => [u.userId, u.mode]).sort(), [[ids.userA1, 'viewing'], [ids.userA2, 'typing']].sort());
  assert.equal((await as('A1', 'POST', `/inbox/conversations/${c.id}/presence`, { mode: 'dancing' })).status, 400);
  await as('A1', 'POST', `/inbox/conversations/${c.id}/presence`, { mode: 'left' });
  assert.equal((await as('A3', 'GET', `/inbox/conversations/${c.id}/presence`)).body.data.users.length, 1);
  const key = `${ids.org}:${c.id}`;
  assert.equal(ext().getPresence(ids.org, c.id).length, 1);
  assert.ok(key);
});

test('unread counts: per scope, reset on read, role aware', async () => {
  const c = (await ingest('9811100030')).conversation;
  await ingest('9811100030', 'second');
  const before = (await as('Admin', 'GET', '/inbox/counts')).body.data;
  assert.ok(before.unassigned.unread >= 2);
  assert.equal((await as('A1', 'POST', `/conversations/${c.id}/read`)).body.data.unreadCount, 0);
  const after = (await as('Admin', 'GET', '/inbox/counts')).body.data;
  assert.equal(before.unassigned.unread - after.unassigned.unread, 2);
  const agent = (await as('A3', 'GET', '/inbox/counts')).body.data;
  assert.ok(agent.all.conversations <= after.all.conversations, 'agent total excludes others’ threads');
});

test('side panel: Grow contact, deals and lead score, read only; org isolated', async () => {
  const lead = await create('api::lead-company.lead-company', { companyName: 'Acme', score: 72, aiScore: 81, aiScoreLabel: 'HOT', organization: ids.org });
  const contact = await create('api::contact.contact', { firstName: 'Ravi', lastName: 'K', phone: '+91 98111 00040', leadCompany: lead.id, organization: ids.org });
  await create('api::deal.deal', { name: 'Ravi renewal', value: 5000, stage: 'proposal', contact: contact.id, organization: ids.org });
  const c = (await ingest('9811100040')).conversation;
  assert.equal(c.contact.id, contact.id, 'matched the Grow contact');
  const res = await as('Admin', 'GET', `/inbox/conversations/${c.id}/context`);
  assert.equal(res.status, 200, JSON.stringify(res.body));
  assert.equal(res.body.data.contact.firstName, 'Ravi');
  assert.equal(res.body.data.deals[0].name, 'Ravi renewal');
  assert.equal(res.body.data.leadScore.score, 72);
  assert.equal(res.body.data.leadScore.aiScore, 81);
  assert.equal((await api('GET', `/inbox/conversations/${c.id}/context`, { token: ids.jwtOther, org: ids.orgOther })).status, 404);
});

test('dev seed script refuses production, non-SaaS and remote databases', () => {
  const { assertLocalDev } = require('../../scripts/dev-seed-connect-inbox');
  assert.deepEqual(assertLocalDev({ PLATFORM_MODE: 'saas', NODE_ENV: 'development', DATABASE_CLIENT: 'sqlite' }), []);
  assert.deepEqual(assertLocalDev({ PLATFORM_MODE: 'saas', DATABASE_CLIENT: 'postgres', DATABASE_HOST: '127.0.0.1' }), []);
  assert.ok(assertLocalDev({ PLATFORM_MODE: 'saas', NODE_ENV: 'production' }).length);
  assert.ok(assertLocalDev({ PLATFORM_MODE: 'internal' }).length);
  assert.ok(assertLocalDev({ PLATFORM_MODE: 'saas', DATABASE_CLIENT: 'postgres', DATABASE_HOST: 'db.railway.internal' }).length);
  assert.ok(assertLocalDev({ PLATFORM_MODE: 'saas', DATABASE_CLIENT: 'postgres', DATABASE_URL: 'postgres://u:p@prod.example.com/db' }).length);
});
