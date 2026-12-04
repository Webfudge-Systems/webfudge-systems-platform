'use strict';

/**
 * Connect C20: consent, STOP/START, send gate, retention, export/delete, isolation.
 * isolation, credential encryption. Real Strapi on a throwaway SQLite DB.
 *   npm run test:connect-consent   (from apps/backend)
 */
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');

const DB_REL = `.tmp/test-consent-${process.pid}-${Date.now()}.db`;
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

const C = () => require('../../src/utils/connect-consent');
const I = () => require('../../src/utils/connect-inbox');
const ingest = (org, channel, from, body, extra = {}) => I().ingestInboundMessage({ org: ids[`org${org}`], channel, externalContactId: from, message: { body, ...extra } });
const activity = (orgId, subjectType) => app.db.query('api::crm-activity.crm-activity').findMany({ where: { organization: orgId, subjectType }, populate: { actor: true } });
const send = (body) => asA('POST', `/conversations/${ids.convA}/messages`, body);

test('setup: channel + contact + conversation', async () => {
  ids.chA = (await create('api::connect.channel', { name: 'WA A', type: 'whatsapp', provider: 'none', organization: ids.orgA })).id;
  ids.chB = (await create('api::connect.channel', { name: 'WA B', type: 'whatsapp', provider: 'none', organization: ids.orgB })).id;
  const r = await ingest('A', { id: ids.chA }, '919811100001', 'hello there', { providerMessageId: 'p1', profileName: 'Asha' });
  ids.convA = r.conversation.id;
  ids.contactA = r.conversation.contact.id;
  const rb = await I().ingestInboundMessage({ org: ids.orgB, channel: { id: ids.chB }, externalContactId: '919811100001', message: { body: 'hi', providerMessageId: 'pb1' } });
  ids.contactB = rb.conversation.contact.id;
  assert.notEqual(ids.contactA, ids.contactB);
});

test('send gate: marketing blocked without opt-in, even forged; service allowed; audit trail written', async () => {
  const forgedTpl = { type: 'template', template: { name: 'promo', category: 'weird' }, category: 'utility' };
  let r = await send(forgedTpl);
  assert.equal(r.status, 403, 'template of unknown category is treated as marketing');
  r = await send({ type: 'template', template: { name: 'promo' } });
  assert.equal(r.status, 403);
  r = await send({ type: 'text', body: 'flash sale!', category: 'marketing' });
  assert.equal(r.status, 403);
  assert.equal((await send({ type: 'text', body: 'Your order shipped' })).status, 201, 'service reply is allowed');
  const sends = await activity(ids.orgA, 'connect_message');
  assert.ok(sends.some((a) => a.meta?.blocked && a.meta.category === 'marketing'), 'blocked attempt audited');
  assert.ok(sends.some((a) => a.action === 'create' && a.actor), 'successful send audited with actor');
});

test('opt-in via admin API needs a reason; then marketing passes; opt-out blocks it again', async () => {
  const url = `/connect-consent/contacts/${ids.contactA}/consent`;
  assert.equal((await asA('PUT', url, { channelType: 'whatsapp', status: 'opted_in' })).status, 400, 'reason required');
  assert.equal((await asA('PUT', url, { channelType: 'whatsapp', status: 'opted_in', reason: 'Ticked box on the signup form' })).status, 200);
  assert.equal((await send({ type: 'template', template: { name: 'promo', category: 'marketing' } })).status, 201);
  const out = await ingest('A', { id: ids.chA }, '919811100001', 'STOP', { providerMessageId: 'p2' });
  assert.ok(!out.duplicate);
  const rec = await C().getConsent(ids.orgA, ids.contactA, 'whatsapp');
  assert.equal(rec.status, 'opted_out');
  assert.equal(rec.source, 'keyword');
  assert.equal((await send({ type: 'template', template: { name: 'promo', category: 'marketing' } })).status, 403, 'opted-out contacts never get marketing');
  assert.equal((await send({ type: 'text', body: 'ok noted' })).status, 403, 'service blocked after opt-out (default policy)');
  const rs = await ingest('A', { id: ids.chA }, '919811100001', 'band karo ji', { providerMessageId: 'p3' });
  assert.ok(rs);
  assert.equal((await C().getConsent(ids.orgA, ids.contactA, 'whatsapp')).status, 'opted_out', 'sentence is not a keyword');
  await ingest('A', { id: ids.chA }, '919811100001', 'start', { providerMessageId: 'p4' });
  const back = await C().getConsent(ids.orgA, ids.contactA, 'whatsapp');
  assert.equal(back.status, 'opted_in');
  assert.deepEqual(back.history.map((h) => h.status), ['opted_in', 'opted_out', 'opted_in']);
  const g = await asA('GET', `/connect-consent/contacts/${ids.contactA}`);
  assert.equal(g.body.data.consent[0].history.length, 3);
});

test('consent is per channel: whatsapp opt-out does not affect another channel type', async () => {
  await C().setConsent({ orgId: ids.orgA, contactId: ids.contactA, channelType: 'whatsapp', status: 'opted_out', source: 'manual', reason: 'test' });
  const em = await C().canSendMessage({ org: ids.orgA, contact: ids.contactA, channel: { type: 'email' }, category: 'utility' });
  assert.equal(em.allowed, true);
  assert.equal((await C().canSendMessage({ org: ids.orgA, contact: ids.contactA, channel: { type: 'whatsapp' }, category: 'authentication' })).allowed, true);
});

test('isolation: other org cannot read/change/export/delete; consent of org A does not leak to B', async () => {
  const b = (m, u, x) => asB(m, u, x);
  assert.equal((await b('GET', `/connect-consent/contacts/${ids.contactA}`)).status, 404);
  assert.equal((await b('PUT', `/connect-consent/contacts/${ids.contactA}/consent`, { channelType: 'whatsapp', status: 'opted_in', reason: 'x' })).status, 404);
  assert.equal((await b('GET', `/connect-consent/contacts/${ids.contactA}/export`)).status, 404);
  assert.equal((await b('DELETE', `/connect-consent/contacts/${ids.contactA}?confirm=yes`)).status, 404);
  assert.equal((await b('GET', '/connect-consent/contacts?search=Asha')).body.data.every((c) => c.id === ids.contactB), true);
  assert.equal((await C().canSendMessage({ org: ids.orgB, contact: ids.contactA, channel: { type: 'whatsapp' }, category: 'marketing' })).allowed, false);
  assert.equal((await C().getConsent(ids.orgB, ids.contactB, 'whatsapp')), null);
});

test('settings: admin only, validated, audited; non-admin member rejected', async () => {
  assert.equal((await asA('PUT', '/connect-consent/settings', { retentionDays: 0 })).status, 400);
  assert.equal((await asA('PUT', '/connect-consent/settings', { retentionDays: 'abc' })).status, 400);
  const ok = await asA('PUT', '/connect-consent/settings', { retentionDays: 30, requireOptInForMarketing: true });
  assert.equal(ok.body.data.retentionDays, 30);
  assert.equal((await asA('GET', '/connect-consent/settings')).body.data.retentionDays, 30);
  assert.equal((await asB('GET', '/connect-consent/settings')).body.data.retentionDays, null, 'B keeps the default');
  assert.ok((await activity(ids.orgA, 'connect_messaging_settings')).length >= 1);
  const m = await app.plugin('users-permissions').service('user').add({ username: `mem${Date.now()}`, email: `mem@connect.test`, firstName: 'Mem', password: 'Passw0rd!x', confirmed: true, provider: 'local' });
  await require('../../src/utils/saas-org').addMember(app, { orgId: ids.orgA, userId: m.id, role: 'Member' });
  const tok = app.plugin('users-permissions').service('jwt').issue({ id: m.id });
  assert.equal((await api('GET', '/connect-consent/settings', { token: tok, org: ids.orgA })).status, 403);
  assert.equal((await api('GET', `/connect-consent/contacts/${ids.contactA}/export`, { token: tok, org: ids.orgA })).status, 403);
});

test('retention: removes only old messages of orgs with a window; B (no window) untouched', async () => {
  const old = new Date(Date.now() - 40 * 86400000);
  const conv = await create('api::connect.conversation', { organization: ids.orgA, channel: ids.chA, contact: ids.contactA, status: 'open', tags: [], unreadCount: 0 });
  const oldMsg = await create('api::connect.message', { organization: ids.orgA, conversation: conv.id, channel: ids.chA, direction: 'inbound', type: 'text', body: 'ancient', status: 'delivered' });
  await app.db.query('api::connect.message').update({ where: { id: oldMsg.id }, data: { createdAt: old } });
  await app.db.query('api::connect.conversation').update({ where: { id: conv.id }, data: { createdAt: old, lastMessageAt: old } });
  const oldB = await create('api::connect.message', { organization: ids.orgB, conversation: (await app.db.query('api::connect.conversation').findOne({ where: { organization: ids.orgB } })).id, channel: ids.chB, direction: 'inbound', type: 'text', body: 'b-old', status: 'delivered' });
  await app.db.query('api::connect.message').update({ where: { id: oldB.id }, data: { createdAt: old } });
  const r = await C().runRetention();
  assert.ok(r.messages >= 1);
  assert.equal(await app.db.query('api::connect.message').findOne({ where: { id: oldMsg.id } }), null);
  assert.equal(await app.db.query('api::connect.conversation').findOne({ where: { id: conv.id } }), null, 'emptied stale conversation removed');
  assert.ok(await app.db.query('api::connect.message').findOne({ where: { id: oldB.id } }), 'no retention set for B: kept forever');
  assert.ok(await app.db.query('api::connect.message').findOne({ where: { organization: ids.orgA, conversation: ids.convA } }), 'recent messages kept');
});

test('export + delete: JSON of the contact data; erase keeps tombstone + audit; opt-out survives', async () => {
  await C().setConsent({ orgId: ids.orgA, contactId: ids.contactA, channelType: 'whatsapp', status: 'opted_out', source: 'manual', reason: 'user asked' });
  const ex = await asA('GET', `/connect-consent/contacts/${ids.contactA}/export`);
  assert.equal(ex.status, 200);
  assert.equal(ex.body.data.contact.id, ids.contactA);
  assert.ok(ex.body.data.conversations[0].messages.length >= 2);
  assert.ok(ex.body.data.consent[0].history.length >= 1);
  assert.ok(!JSON.stringify(ex.body).includes('identityKey'));
  assert.equal((await asA('DELETE', `/connect-consent/contacts/${ids.contactA}`)).status, 400, 'needs confirm=yes');
  const del = await asA('DELETE', `/connect-consent/contacts/${ids.contactA}?confirm=yes`);
  assert.equal(del.status, 200);
  assert.ok(del.body.data.messages >= 2 && del.body.data.conversations >= 1 && del.body.data.identities >= 1);
  assert.equal(await app.db.query('api::connect.message').count({ where: { organization: ids.orgA, conversation: ids.convA } }), 0);
  assert.equal(await app.db.query('api::connect.contact-identity').count({ where: { organization: ids.orgA, contact: ids.contactA } }), 0);
  const rec = await C().getConsent(ids.orgA, ids.contactA, 'whatsapp');
  assert.equal(rec.status, 'opted_out', 'opt-out tombstone survives erasure');
  assert.equal(rec.evidence.tombstone, true);
  assert.deepEqual(rec.history, []);
  assert.ok((await activity(ids.orgA, 'connect_data_delete')).length === 1);
  assert.ok((await activity(ids.orgA, 'connect_data_export')).length >= 1);
  assert.ok(await app.db.query('api::connect.message').findOne({ where: { organization: ids.orgB } }), 'org B data untouched');
});
