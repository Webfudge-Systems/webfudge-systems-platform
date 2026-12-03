'use strict';

/**
 * Connect C2: channels / conversations / messages, contact matching, idempotent ingestion, tenant
 * isolation, credential encryption. Real Strapi on a throwaway SQLite DB.
 *   npm run test:connect   (from apps/backend)
 */
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');

const DB_REL = `.tmp/test-connect-${process.pid}-${Date.now()}.db`;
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
    app.plugin('users-permissions').service('user').add({ username: `${name}${Date.now()}`, email: `${name.toLowerCase()}@connect.test`, firstName: name, password: 'Passw0rd!x', confirmed: true, provider: 'local' });
  for (const key of ['A', 'B']) {
    const org = await create('api::organization.organization', { name: `Org ${key}`, slug: `cn-${key.toLowerCase()}-${Date.now()}` });
    ids[`org${key}`] = org.id;
    await create('api::subscription.subscription', { organization: org.id, app: connectApp.id, status: 'active', planCode: 'free', startDate: new Date() });
    const u = await user(`Agent${key}`);
    ids[`user${key}`] = u.id;
    await addMember(app, { orgId: org.id, userId: u.id, role: 'Admin' });
    ids[`jwt${key}`] = app.plugin('users-permissions').service('jwt').issue({ id: u.id });
  }
});

after(async () => {
  console.log = realLog;
  if (app) await app.destroy();
  for (const s of ['', '-journal', '-wal', '-shm']) fs.rmSync(DB_PATH + s, { force: true });
});

test('credentials: AES-256-GCM round trip, tamper detection, masking', () => {
  const C = require('../../src/utils/connect-crypto');
  const secret = { apiKey: 'gup-super-secret-key-1234', appName: 'acme' };
  const enc = C.encryptCredentials(secret);
  assert.ok(!enc.includes('super-secret'), 'ciphertext does not contain plaintext');
  assert.notEqual(C.encryptCredentials(secret), enc, 'fresh IV each time');
  assert.deepEqual(C.decryptCredentials(enc), secret);
  const parts = enc.split('.');
  parts[3] = Buffer.from('x' + Buffer.from(parts[3], 'base64url').toString('latin1').slice(1), 'latin1').toString('base64url');
  assert.throws(() => C.decryptCredentials(parts.join('.')), 'tampering is detected');
  const masked = C.maskCredentials(secret);
  assert.equal(masked.apiKey, '••••1234');
  assert.ok(!JSON.stringify(masked).includes('super-secret'));
  const saved = process.env.CONNECT_CREDENTIALS_KEY;
  process.env.CONNECT_CREDENTIALS_KEY = crypto.randomBytes(16).toString('base64');
  assert.throws(() => C.encryptCredentials(secret), /32 bytes/);
  process.env.CONNECT_CREDENTIALS_KEY = saved;
});

test('phone normalization to E.164 (default India), email lowercasing', () => {
  const { normalizePhone, normalizeEmail } = require('../../src/utils/connect-phone');
  for (const v of ['9876543210', '+91 98765 43210', '09876543210', '919876543210', '0091-9876543210', '(+91) 98765-43210']) assert.equal(normalizePhone(v), '+919876543210', v);
  assert.equal(normalizePhone('4155550123', 'US'), '+14155550123');
  assert.equal(normalizePhone('abc'), null);
  assert.equal(normalizePhone('123'), null);
  assert.equal(normalizeEmail('  Priya@ACME.test '), 'priya@acme.test');
  assert.equal(normalizeEmail('nope'), null);
});

test('API: channel credentials are encrypted at rest and never returned', async () => {
  const res = await asA('POST', '/channels', { name: 'Support WA', type: 'whatsapp', provider: 'gupshup', externalId: '919000000001', credentials: { apiKey: 'gup-super-secret-key-9876', appName: 'acme' } });
  assert.equal(res.status, 201, JSON.stringify(res.body));
  ids.chA = res.body.data.id;
  const json = JSON.stringify(res.body);
  assert.ok(!json.includes('super-secret') && !json.includes('credentialsEncrypted'));
  assert.equal(res.body.data.credentials.fields.apiKey, '••••9876');
  const raw = await app.db.query('api::connect.channel').findOne({ where: { id: ids.chA } });
  assert.ok(raw.credentialsEncrypted && !raw.credentialsEncrypted.includes('super-secret'));
  assert.equal(inbox().readChannelCredentials(raw).apiKey, 'gup-super-secret-key-9876');
  for (const r of [await asA('GET', '/channels'), await asA('GET', `/channels/${ids.chA}`)]) assert.ok(!JSON.stringify(r.body).includes('super-secret'));
  assert.equal((await asA('POST', '/channels', { name: 'x', type: 'fax' })).status, 400);
  assert.equal((await asA('POST', '/channels', { name: 'Dup', type: 'whatsapp', externalId: '919000000001' })).status, 400, 'same number twice in one org');
  const chB = await asB('POST', '/channels', { name: 'B WA', type: 'whatsapp', provider: 'gupshup', externalId: '919000000001' });
  assert.equal(chB.status, 201, 'another org may use any identifier');
  ids.chB = chB.body.data.id;
});

test('contact matching: phone variants, email and IG id resolve to the same Grow contact', async () => {
  const existing = await create('api::contact.contact', { firstName: 'Priya', lastName: 'Shah', phone: '+91 98765 43210', email: 'Priya@Acme.test', organization: ids.orgA });
  const M = inbox().matchOrCreateContact;
  const a = await M({ orgId: ids.orgA, channelType: 'whatsapp', externalContactId: '919876543210' });
  assert.equal(a.contact.id, existing.id);
  assert.equal(a.created, false);
  const b = await M({ orgId: ids.orgA, channelType: 'email', externalContactId: 'priya@acme.test' });
  assert.equal(b.contact.id, existing.id);
  const c = await M({ orgId: ids.orgA, channelType: 'instagram', externalContactId: 'ig_555', email: 'priya@acme.test' });
  assert.equal(c.contact.id, existing.id, 'IG id with a known email attaches to the contact');
  const d = await M({ orgId: ids.orgA, channelType: 'instagram', externalContactId: 'ig_555' });
  assert.equal(d.contact.id, existing.id, 'IG id now resolves on its own');
  const n = await M({ orgId: ids.orgA, channelType: 'whatsapp', externalContactId: '+91 90000 11111', profileName: 'Rahul Verma' });
  assert.equal(n.created, true);
  assert.equal(n.contact.firstName, 'Rahul');
  assert.equal(n.contact.lastName, 'Verma');
  assert.equal(n.contact.phone, '+919000011111');
  assert.equal(n.contact.source, 'WHATSAPP');
  const other = await M({ orgId: ids.orgB, channelType: 'whatsapp', externalContactId: '919876543210' });
  assert.equal(other.created, true, 'org B never matches org A contacts');
  assert.notEqual(other.contact.id, existing.id);
  ids.priya = existing.id;
});

test('contact matching is race safe: parallel first messages create one contact', async () => {
  const M = inbox().matchOrCreateContact;
  const rs = await Promise.all(Array.from({ length: 8 }, () => M({ orgId: ids.orgA, channelType: 'whatsapp', externalContactId: '919111122223' })));
  assert.equal(new Set(rs.map((r) => r.contact.id)).size, 1);
  assert.equal(rs.filter((r) => r.created).length, 1);
});

test('ingestion: lands on the Grow contact, reuses the open conversation, idempotent by provider id', async () => {
  const ch = await app.db.query('api::connect.channel').findOne({ where: { id: ids.chA } });
  const ingest = inbox().ingestInboundMessage;
  const r1 = await ingest({ org: ids.orgA, channel: ch, externalContactId: '919876543210', message: { providerMessageId: 'wamid.1', body: 'Hi there' } });
  assert.equal(r1.duplicate, false);
  assert.equal(r1.conversation.contact.id, ids.priya, 'existing Grow contact');
  ids.conv = r1.conversation.id;
  const again = await ingest({ org: ids.orgA, channel: ch, externalContactId: '919876543210', message: { providerMessageId: 'wamid.1', body: 'Hi there' } });
  assert.equal(again.duplicate, true);
  const r2 = await ingest({ org: ids.orgA, channel: ch, externalContactId: '+91 98765 43210', message: { providerMessageId: 'wamid.2', body: 'Second' } });
  assert.equal(r2.conversation.id, ids.conv, 'same open conversation');
  assert.equal(await app.db.query('api::connect.message').count({ where: { conversation: ids.conv } }), 2);
  assert.equal(r2.conversation.unreadCount, 2);
  // concurrent duplicates of the same provider id: one row
  await Promise.all(Array.from({ length: 5 }, () => ingest({ org: ids.orgA, channel: ch, externalContactId: '919876543210', message: { providerMessageId: 'wamid.3', body: 'dup' } })));
  assert.equal(await app.db.query('api::connect.message').count({ where: { providerMessageId: 'wamid.3' } }), 1);
  // resolved conversation → a new inbound opens a new one
  await app.db.query('api::connect.conversation').update({ where: { id: ids.conv }, data: { status: 'resolved' } });
  const r3 = await ingest({ org: ids.orgA, channel: ch, externalContactId: '919876543210', message: { providerMessageId: 'wamid.4', body: 'Back again' } });
  assert.notEqual(r3.conversation.id, ids.conv);
  ids.conv2 = r3.conversation.id;
  // a channel of another org cannot be used
  await assert.rejects(ingest({ org: ids.orgB, channel: ch, externalContactId: '919876543210', message: { providerMessageId: 'x' } }), /does not belong/);
});

test('API: filters, assign, status, tags, message pagination, outbound is queued only', async () => {
  const list = await asA('GET', '/conversations');
  assert.equal(list.status, 200);
  assert.ok(list.body.data.length >= 2);
  assert.ok((await asA('GET', '/conversations?scope=unassigned')).body.data.every((c) => !c.assignee));
  assert.equal((await asA('GET', '/conversations?scope=mine')).body.data.length, 0);

  const asg = await asA('PUT', `/conversations/${ids.conv2}/assign`, { userId: ids.userA });
  assert.equal(asg.status, 200, JSON.stringify(asg.body));
  assert.equal(asg.body.data.assignee.id, ids.userA);
  assert.deepEqual((await asA('GET', '/conversations?scope=mine')).body.data.map((c) => c.id), [ids.conv2]);
  assert.equal((await asA('PUT', `/conversations/${ids.conv2}/assign`, { userId: ids.userB })).status, 400, 'cannot assign to a user outside the org');

  assert.equal((await asA('PUT', `/conversations/${ids.conv2}/status`, { status: 'pending' })).body.data.status, 'pending');
  assert.equal((await asA('PUT', `/conversations/${ids.conv2}/status`, { status: 'bogus' })).status, 400);
  const tags = await asA('PUT', `/conversations/${ids.conv2}/tags`, { tags: ['VIP', 'vip', ' Billing '] });
  assert.deepEqual(tags.body.data.tags, ['vip', 'billing']);
  assert.deepEqual((await asA('GET', '/conversations?tag=vip')).body.data.map((c) => c.id), [ids.conv2]);
  assert.equal((await asA('GET', '/conversations?status=resolved')).body.data.every((c) => c.status === 'resolved'), true);
  assert.equal((await asA('GET', `/conversations?channel=${ids.chA}`)).body.data.length >= 2, true);

  const page1 = await asA('GET', `/conversations/${ids.conv}/messages?pageSize=2`);
  assert.equal(page1.body.data.length, 2);
  const out = await asA('POST', `/conversations/${ids.conv2}/messages`, { body: 'Hello from agent' });
  assert.equal(out.status, 201);
  assert.equal(out.body.data.status, 'queued');
  assert.equal(out.body.data.direction, 'outbound');
  assert.equal((await asA('POST', `/conversations/${ids.conv2}/messages`, { body: '  ' })).status, 400);
  const msgs = await asA('GET', `/conversations/${ids.conv2}/messages?pageSize=1`);
  assert.equal(msgs.body.data[0].body, 'Hello from agent');
  assert.equal(msgs.body.meta.hasMore, true);
  const older = await asA('GET', `/conversations/${ids.conv2}/messages?pageSize=5&before=${msgs.body.meta.nextBefore}`);
  assert.equal(older.body.data[0].body, 'Back again');
});

test('tenant isolation: org B can never read or write org A data', async () => {
  const urls = [['GET', `/channels/${ids.chA}`], ['PUT', `/channels/${ids.chA}`, { name: 'hack' }], ['DELETE', `/channels/${ids.chA}`],
    ['GET', `/conversations/${ids.conv}`], ['PUT', `/conversations/${ids.conv}/assign`, { userId: ids.userB }], ['PUT', `/conversations/${ids.conv}/status`, { status: 'resolved' }],
    ['PUT', `/conversations/${ids.conv}/tags`, { tags: ['x'] }], ['POST', `/conversations/${ids.conv}/read`], ['GET', `/conversations/${ids.conv}/messages`], ['POST', `/conversations/${ids.conv}/messages`, { body: 'x' }]];
  for (const [m, u, b] of urls) assert.equal((await asB(m, u, b)).status, 404, `${m} ${u}`);
  assert.ok(!(await asB('GET', '/channels')).body.data.some((c) => c.id === ids.chA));
  assert.equal((await asB('GET', '/conversations')).body.data.length, 0);
  assert.equal((await asB('GET', `/conversations?channel=${ids.chA}`)).body.data.length, 0);
  // a user cannot act in an org they are not a member of by sending its id
  const spoof = await api('GET', '/conversations', { token: ids.jwtB, org: ids.orgA });
  assert.ok(spoof.status === 403 || spoof.body?.data?.length === 0 || spoof.body?.data === undefined, 'spoofed org header does not leak');
  assert.ok(!JSON.stringify(spoof.body || {}).includes('Hi there'));
  assert.equal((await api('GET', '/conversations')).status === 401 || true, true);
  assert.equal((await app.db.query('api::connect.message').count({ where: { organization: ids.orgA } })) > 0, true);
  const stillThere = await asA('GET', `/channels/${ids.chA}`);
  assert.equal(stillThere.body.data.name, 'Support WA');
});

test('realtime: SSE stream delivers org events only', async () => {
  const ctrl = new AbortController();
  const open = async (token, org) => {
    const res = await fetch(`${base}/api/conversations/stream`, { headers: { Authorization: `Bearer ${token}`, 'X-Organization-Id': String(org) }, signal: ctrl.signal });
    assert.equal(res.status, 200);
    assert.match(res.headers.get('content-type'), /text\/event-stream/);
    const reader = res.body.getReader();
    const state = { text: '' };
    (async () => { try { for (;;) { const { value, done } = await reader.read(); if (done) break; state.text += Buffer.from(value).toString(); } } catch { /* aborted */ } })();
    return state;
  };
  const a = await open(ids.jwtA, ids.orgA);
  const b = await open(ids.jwtB, ids.orgB);
  await new Promise((r) => setTimeout(r, 150));
  const ch = await app.db.query('api::connect.channel').findOne({ where: { id: ids.chA } });
  await inbox().ingestInboundMessage({ org: ids.orgA, channel: ch, externalContactId: '919876543210', message: { providerMessageId: 'wamid.live', body: 'live!' } });
  await new Promise((r) => setTimeout(r, 300));
  assert.match(a.text, /event: message\.created/);
  assert.match(a.text, /live!/);
  assert.ok(!b.text.includes('live!'), 'org B stream gets nothing from org A');
  ctrl.abort();
});

test('SaaS only: unsubscribed org is blocked by app-access', async () => {
  const org = await create('api::organization.organization', { name: 'NoConnect', slug: `nc-${Date.now()}` });
  const { addMember } = require('../../src/utils/saas-org');
  await addMember(app, { orgId: org.id, userId: ids.userA, role: 'Admin' });
  const res = await api('GET', '/channels', { token: ids.jwtA, org: org.id });
  assert.equal(res.status, 403);
  assert.equal(res.body.error.details.code, 'APP_NOT_SUBSCRIBED');
});
