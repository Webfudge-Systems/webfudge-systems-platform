'use strict';

/**
 * Connect C8: broadcast campaigns (mock transport only, no network). Real Strapi on a throwaway SQLite DB.
 *   npm run test:connect-broadcasts   (from apps/backend)
 */
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');

const DB_REL = `.tmp/test-connect-broadcasts-${process.pid}-${Date.now()}.db`;
const DB_PATH = path.join(__dirname, '..', '..', DB_REL);
const rand = () => crypto.randomBytes(16).toString('base64');
Object.assign(process.env, {
  NODE_ENV: 'test', PLATFORM_MODE: 'saas', DATABASE_CLIENT: 'sqlite', DATABASE_FILENAME: DB_REL,
  JWT_SECRET: rand(), ADMIN_JWT_SECRET: rand(), API_TOKEN_SALT: rand(), TRANSFER_TOKEN_SALT: rand(), ENCRYPTION_KEY: rand(),
  APP_KEYS: [rand(), rand()].join(','), CACHE_API_ENABLED: 'false', CONNECT_CREDENTIALS_KEY: crypto.randomBytes(32).toString('base64'),
  GUPSHUP_TRANSPORT: 'mock', STRAPI_TELEMETRY_DISABLED: 'true', AI_PROVIDER: 'mock', AI_EMBEDDINGS_PROVIDER: 'hash',
});
delete process.env.REDIS_URL;
delete process.env.GUPSHUP_API_KEY;

let app;
let base;
const ids = {};
const realLog = console.log;
if (!process.env.TEST_VERBOSE) console.log = () => {};

// Guard: the only network this suite may touch is the local test server.
const realFetch = globalThis.fetch;
const external = [];
globalThis.fetch = (url, ...rest) => {
  if (!String(url?.url || url).startsWith('http://127.0.0.1')) external.push(String(url?.url || url));
  return realFetch(url, ...rest);
};

const B = () => require('../../src/utils/connect-broadcasts');
const wa = () => require('../../src/utils/connect-whatsapp');
const gs = () => require('../../src/utils/connect-whatsapp/gupshup');
const db = (uid) => app.db.query(uid);
const create = (uid, data) => app.entityService.create(uid, { data });

async function api(method, url, { token, body, org } = {}) {
  const send = () => realFetch(`${base}/api${url}`, {
    method,
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}), ...(org ? { 'X-Organization-Id': String(org) } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  let res;
  try { res = await send(); } catch { res = await send(); } // an idle keep-alive socket may have been closed during a long step
  let json = null;
  try { json = await res.json(); } catch { /* empty */ }
  return { status: res.status, body: json };
}
const asA = (m, u, b) => api(m, u, { token: ids.jwtA, org: ids.orgA, body: b });
const asB = (m, u, b) => api(m, u, { token: ids.jwtB, org: ids.orgB, body: b });

async function waitFor(fn, ms = 20000) {
  const end = Date.now() + ms;
  for (;;) {
    const v = await fn();
    if (v) return v;
    if (Date.now() > end) throw new Error('timed out waiting');
    await new Promise((r) => setTimeout(r, 50));
  }
}
const phoneOf = (i) => `+9190000${String(i).padStart(5, '0')}`;
const mkContact = (orgId, i, extra = {}) => db('api::contact.contact').create({ data: { firstName: `Test${i}`, lastName: `User${i}`, phone: phoneOf(i), source: 'LOADTEST', organization: orgId, ...extra } });
const optIn = (orgId, contactId, status = 'opted_in') => db('api::connect-consent.consent-record').create({ data: { consentKey: `${orgId}:${contactId}:whatsapp`, channelType: 'whatsapp', status, source: 'test', contact: contactId, organization: orgId, history: [] } });
const TEMPLATE = { id: 'tpl-promo-1', name: 'promo_offer', language: 'en', category: 'marketing' };
const body = (over = {}) => ({ name: 'Diwali offer', channelId: ids.chA, audience: { type: 'filter', filter: { source: 'LOADTEST' } }, message: { type: 'template', template: TEMPLATE, variables: [{ source: 'field', value: 'firstName' }, { source: 'static', value: '20% off' }] }, throttlePerMinute: 400, ...over });
const sentCount = (orgId) => db('api::connect.message').count({ where: { organization: orgId, direction: 'outbound', status: 'queued' } });

before(async () => {
  const { createStrapi, compileStrapi } = require('@strapi/strapi');
  app = await createStrapi(await compileStrapi()).load();
  app.cron?.destroy?.(); // the real per-minute cron would race the manual tick() calls below
  app.server.mount();
  await new Promise((r) => app.server.httpServer.listen(0, '127.0.0.1', r));
  base = `http://127.0.0.1:${app.server.httpServer.address().port}`;
  const { addMember } = require('../../src/utils/saas-org');
  const { encryptCredentials } = require('../../src/utils/connect-crypto');
  const I = require('../../src/utils/connect-inbox');
  const appOf = async (slug, name) => {
    const [a] = await app.entityService.findMany('api::app.app', { filters: { slug }, limit: 1 });
    return a || create('api::app.app', { name, slug });
  };
  const apps = [await appOf('connect', 'Connect'), await appOf('crm', 'Grow')];
  const credentials = { apiKey: 'gs_key_' + crypto.randomBytes(8).toString('hex'), appName: 'WfApp', sourceNumber: '919800000000', webhookSecret: 'whsec_x', signatureSecret: 'sig_x' };
  for (const key of ['A', 'B']) {
    const org = await create('api::organization.organization', { name: `Org ${key}`, slug: `bc-${key.toLowerCase()}-${Date.now()}` });
    ids[`org${key}`] = org.id;
    for (const a of apps) await create('api::subscription.subscription', { organization: org.id, app: a.id, status: 'active', planCode: 'free', startDate: new Date() });
    const u = await app.plugin('users-permissions').service('user').add({ username: `bc${key}${Date.now()}`, email: `bc${key.toLowerCase()}@bc.test`, firstName: key, password: 'Passw0rd!x', confirmed: true, provider: 'local' });
    await addMember(app, { orgId: org.id, userId: u.id, role: 'Admin' });
    ids[`user${key}`] = u.id;
    ids[`jwt${key}`] = app.plugin('users-permissions').service('jwt').issue({ id: u.id });
    const ch = await create('api::connect.channel', { name: `WA ${key}`, type: 'whatsapp', provider: 'gupshup', externalId: `98000000${key === 'A' ? '01' : '02'}`, status: 'active', organization: org.id, ...I.credentialColumns(credentials, encryptCredentials) });
    ids[`ch${key}`] = ch.id;
  }
  const agent = await app.plugin('users-permissions').service('user').add({ username: `bcagent${Date.now()}`, email: 'bcagent@bc.test', firstName: 'Ag', password: 'Passw0rd!x', confirmed: true, provider: 'local' });
  await addMember(app, { orgId: ids.orgA, userId: agent.id, role: 'Member' });
  ids.jwtAgent = app.plugin('users-permissions').service('jwt').issue({ id: agent.id });
});

after(async () => {
  console.log = realLog;
  globalThis.fetch = realFetch;
  if (app) await app.destroy();
  for (const s of ['', '-journal', '-wal', '-shm']) fs.rmSync(DB_PATH + s, { force: true });
});

test('access: managers only, template required, own channel only, tenant isolation', async () => {
  assert.equal((await api('GET', '/connect-broadcasts')).status, 401);
  assert.equal((await api('GET', '/connect-broadcasts', { token: ids.jwtAgent, org: ids.orgA })).status, 403, 'agents cannot use campaigns');
  assert.equal((await asA('POST', '/connect-broadcasts', body({ message: { type: 'template', template: {} } }))).status, 400, 'template id required');
  assert.equal((await asA('POST', '/connect-broadcasts', body({ name: '' }))).status, 400);
  assert.equal((await asA('POST', '/connect-broadcasts', body({ throttlePerMinute: 0 }))).status, 400);
  assert.equal((await asA('POST', '/connect-broadcasts', body({ channelId: ids.chB }))).status, 400, 'org B channel is not usable by org A');
  const ok = await asA('POST', '/connect-broadcasts', body({ name: 'Tenant probe' }));
  assert.equal(ok.status, 201);
  assert.equal(ok.body.data.status, 'draft');
  ids.probe = ok.body.data.id;
  assert.equal((await asB('GET', `/connect-broadcasts/${ids.probe}`)).status, 404);
  assert.equal((await asB('POST', `/connect-broadcasts/${ids.probe}/send`)).status, 404);
  assert.equal((await asB('DELETE', `/connect-broadcasts/${ids.probe}`)).status, 404);
  assert.equal((await asB('GET', '/connect-broadcasts')).body.data.length, 0);
  assert.equal((await asA('GET', '/connect-broadcasts')).body.data.length, 1);
  assert.equal((await asA('DELETE', `/connect-broadcasts/${ids.probe}`)).status, 200);
});

test('audience: filters, contact ids and CSV never leak across orgs; preview excludes opt-outs', async () => {
  const mine = await mkContact(ids.orgA, 90001, { source: 'AUD' });
  const out = await mkContact(ids.orgA, 90002, { source: 'AUD' });
  const none = await mkContact(ids.orgA, 90003, { source: 'AUD' });
  const theirs = await mkContact(ids.orgB, 90004, { source: 'AUD' });
  await optIn(ids.orgA, mine.id);
  await optIn(ids.orgA, out.id, 'opted_out');
  await optIn(ids.orgB, theirs.id);
  const pv = await asA('POST', '/connect-broadcasts/preview', { channelId: ids.chA, audience: { type: 'filter', filter: { source: 'AUD', bogus: 'x' } }, message: { type: 'template', template: TEMPLATE } });
  assert.equal(pv.status, 200);
  assert.equal(pv.body.data.total, 3, 'org B contact not included');
  assert.equal(pv.body.data.eligible, 1);
  assert.deepEqual(pv.body.data.skipped, { opted_out: 1, no_opt_in: 1 });
  assert.deepEqual(pv.body.data.ignoredFilters, ['bogus']);
  const byId = await asA('POST', '/connect-broadcasts/preview', { channelId: ids.chA, audience: { type: 'contacts', contactIds: [mine.id, theirs.id] }, message: { type: 'template', template: TEMPLATE } });
  assert.equal(byId.body.data.total, 1, 'foreign contact id is ignored');
  const csv = await asA('POST', '/connect-broadcasts/preview', { channelId: ids.chA, audience: { type: 'csv', rows: [{ phone: '98765 43210', name: 'A' }, { phone: '9876543210' }, { phone: 'abc' }] } });
  assert.deepEqual([csv.body.data.total, csv.body.data.eligible, csv.body.data.skipped], [3, 1, { duplicate: 1, invalid_phone: 1 }]);
  assert.equal(await db('api::contact.contact').count({ where: { organization: ids.orgA, phone: { $containsi: '9876543210' } } }), 0, 'preview creates nothing');
  assert.equal((await asB('POST', '/connect-broadcasts/preview', { channelId: ids.chA, audience: { type: 'filter', filter: {} } })).status, 400, 'org A channel refused for org B');
  void none;
});

test('1,000-contact campaign: throttled send through the adapter, funnel numbers are exact', async () => {
  const N = 1000;
  const cs = [];
  for (let i = 1; i <= N; i += 1) {
    // 5 duplicate phones (same number as contact 1), 40 opted out, 10 without any opt-in
    cs.push(await mkContact(ids.orgA, i <= N - 5 ? i : 1));
  }
  const dups = cs.slice(N - 5).map((c) => c.id);
  const pool = cs.slice(0, N - 5);
  for (const c of pool.slice(0, 40)) await optIn(ids.orgA, c.id, 'opted_out');
  for (const c of pool.slice(40, 50)) void c; // no consent record: unknown
  for (const c of pool.slice(50)) await optIn(ids.orgA, c.id);
  for (const id of dups) await optIn(ids.orgA, id);

  const created = await asA('POST', '/connect-broadcasts', body({ throttlePerMinute: 400 }));
  assert.equal(created.status, 201);
  const id = created.body.data.id;
  const calls0 = gs().getTransport().calls.length;
  const started = await asA('POST', `/connect-broadcasts/${id}/send`);
  assert.equal(started.status, 200);
  assert.equal(started.body.data.status, 'sending');
  assert.equal((await asA('PUT', `/connect-broadcasts/${id}`, { name: 'x' })).status, 409, 'cannot edit once sending');

  // throttle: 400 per minute. Three minutes of cron ticks send 400 + 400 + the rest.
  let now = new Date();
  const t1 = await B().tick({ now });
  assert.equal(t1.sent, 400);
  assert.equal((await B().tick({ now: new Date(+now + 10e3) })).sent, 0, 'second tick inside the same minute sends nothing');
  const mid = await asA('GET', `/connect-broadcasts/${id}`);
  assert.equal(mid.body.data.stats.pending, 945 - 400);
  now = new Date(+now + 61e3);
  assert.equal((await B().tick({ now })).sent, 400);
  now = new Date(+now + 61e3);
  assert.equal((await B().tick({ now })).sent, 145);
  assert.equal((await asA('GET', `/connect-broadcasts/${id}`)).body.data.status, 'completed');

  await waitFor(async () => (await sentCount(ids.orgA)) === 0);
  const calls = gs().getTransport().calls.slice(calls0);
  assert.equal(calls.length, 945, 'one provider call per eligible recipient, none for skipped ones');
  const form = calls.find((c) => JSON.parse(c.form.template).params[0] === 'Test60');
  assert.deepEqual(JSON.parse(form.form.template), { id: 'tpl-promo-1', params: ['Test60', '20% off'] });
  assert.ok(calls.every((c) => c.url.endsWith('/wa/api/v1/template/msg')), 'template endpoint only');

  // Status callbacks arrive from the provider (through the same code path as the real webhook).
  const recs = await db('api::connect-broadcast.recipient').findMany({ where: { broadcast: id, status: 'queued' }, populate: { message: true }, orderBy: { id: 'asc' }, limit: 2000 });
  assert.equal(recs.length, 945);
  const apply = (r, status, extra = {}) => wa().applyStatus(ids.orgA, ids.chA, { providerMessageId: r.message.providerMessageId, status, ...extra });
  const failed = recs.slice(0, 15);
  const delivered = recs.slice(15, 315);
  const read = recs.slice(315, 715);
  for (const r of failed) await apply(r, 'failed', { errorMessage: 'Number is not on WhatsApp (code 131026)' });
  for (const r of delivered) await apply(r, 'delivered');
  for (const r of read) { await apply(r, 'delivered'); await apply(r, 'read'); }
  // 60 of the readers reply
  const I = require('../../src/utils/connect-inbox');
  for (const [k, r] of read.slice(0, 60).entries()) {
    const c = await db('api::contact.contact').findOne({ where: { id: (await db('api::connect-broadcast.recipient').findOne({ where: { id: r.id }, populate: { contact: true } })).contact.id } });
    await I.ingestInboundMessage({ org: { id: ids.orgA }, channel: { id: ids.chA }, externalContactId: c.phone.replace('+', ''), message: { type: 'text', body: 'Interested!', providerMessageId: `reply-${k}`, phone: c.phone } });
  }

  const s = (await asA('GET', `/connect-broadcasts/${id}`)).body.data.stats;
  assert.equal(s.total, 1000);
  assert.equal(s.skipped, 55);
  assert.deepEqual(s.skippedReasons, { opted_out: 40, no_opt_in: 10, duplicate: 5 });
  assert.equal(s.sent, 945 - 15, 'sent counts everything that left, minus failures');
  assert.equal(s.delivered, 700);
  assert.equal(s.read, 400);
  assert.equal(s.replied, 60);
  assert.equal(s.failed, 15);
  assert.deepEqual(s.errors, { 'Number is not on WhatsApp (code 131026)': 15 });
  assert.equal(s.pending, 0);
  assert.equal(s.clicks, null, 'click tracking is not built');
  assert.equal(s.total, s.skipped + s.failed + s.pending + s.queued + s.sent);

  const failedList = await asA('GET', `/connect-broadcasts/${id}/recipients?status=failed&pageSize=100`);
  assert.equal(failedList.body.meta.total, 15);
  assert.equal(failedList.body.data[0].error, 'Number is not on WhatsApp (code 131026)');
  assert.equal((await asA('GET', `/connect-broadcasts/${id}/recipients?status=read`)).body.meta.total, 400);
  assert.equal((await asB('GET', `/connect-broadcasts/${id}/recipients`)).status, 404);
  // replies are ordinary inbox conversations
  assert.equal(await db('api::connect.conversation').count({ where: { organization: ids.orgA, lastInboundAt: { $notNull: true } } }) >= 60, true);
  ids.big = id;
});

test('opt-out after start: a STOP keyword removes the contact from the remaining sends', async () => {
  const cs = [];
  for (let i = 0; i < 4; i += 1) {
    const c = await mkContact(ids.orgA, 70000 + i, { source: 'STOPTEST' });
    await optIn(ids.orgA, c.id);
    cs.push(c);
  }
  const b = (await asA('POST', '/connect-broadcasts', body({ audience: { type: 'filter', filter: { source: 'STOPTEST' } }, throttlePerMinute: 10 }))).body.data;
  await asA('POST', `/connect-broadcasts/${b.id}/send`);
  const I = require('../../src/utils/connect-inbox');
  await I.ingestInboundMessage({ org: { id: ids.orgA }, channel: { id: ids.chA }, externalContactId: cs[2].phone.replace('+', ''), message: { type: 'text', body: 'STOP', providerMessageId: 'stop-1', phone: cs[2].phone } });
  const r = await B().processBatch({ orgId: ids.orgA, id: b.id });
  assert.equal(r.queued, 3);
  assert.equal(r.skipped, 1);
  const s = (await asA('GET', `/connect-broadcasts/${b.id}`)).body.data.stats;
  assert.equal(s.skippedReasons.consent_blocked, 1);
  assert.equal(await db('api::connect.message').count({ where: { organization: ids.orgA, conversation: { contact: cs[2].id }, direction: 'outbound' } }), 0, 'nothing was sent to the opted-out contact');
  await waitFor(async () => (await sentCount(ids.orgA)) === 0);
});

test('schedule, pause / resume, cancel', async () => {
  const c = await mkContact(ids.orgA, 71000, { source: 'SCHED' });
  await optIn(ids.orgA, c.id);
  const c2 = await mkContact(ids.orgA, 71001, { source: 'SCHED' });
  await optIn(ids.orgA, c2.id);
  const b = (await asA('POST', '/connect-broadcasts', body({ audience: { type: 'filter', filter: { source: 'SCHED' } }, throttlePerMinute: 1 }))).body.data;
  assert.equal((await asA('POST', `/connect-broadcasts/${b.id}/schedule`, { scheduledAt: new Date(Date.now() - 1000).toISOString() })).status, 400, 'must be in the future');
  const at = new Date(Date.now() + 3600e3);
  const sc = await asA('POST', `/connect-broadcasts/${b.id}/schedule`, { scheduledAt: at.toISOString() });
  assert.equal(sc.body.data.status, 'scheduled');
  assert.deepEqual(await B().tick({ now: new Date() }), { started: 0, sent: 0 }, 'not due yet');
  const t = await B().tick({ now: new Date(+at + 1000) });
  assert.equal(t.started, 1);
  assert.equal(t.sent, 1, 'throttle of 1 per minute');
  assert.equal((await asA('POST', `/connect-broadcasts/${b.id}/pause`)).body.data.status, 'paused');
  assert.equal((await B().tick({ now: new Date(+at + 200e3) })).sent, 0, 'paused sends nothing');
  assert.equal((await asA('POST', `/connect-broadcasts/${b.id}/pause`)).status, 409);
  assert.equal((await asA('POST', `/connect-broadcasts/${b.id}/resume`)).body.data.status, 'sending');
  const cancelled = await asA('POST', `/connect-broadcasts/${b.id}/cancel`);
  assert.equal(cancelled.body.data.status, 'cancelled');
  const s = (await asA('GET', `/connect-broadcasts/${b.id}`)).body.data.stats;
  assert.deepEqual([s.queued + s.sent, s.skippedReasons.cancelled], [1, 1], 'sent one, cancelled the other');
  assert.equal((await asA('POST', `/connect-broadcasts/${b.id}/send`)).status, 409);
  assert.equal((await asA('DELETE', `/connect-broadcasts/${b.id}`)).status, 200);
  assert.equal(await db('api::connect-broadcast.recipient').count({ where: { broadcast: b.id } }), 0);
  await waitFor(async () => (await sentCount(ids.orgA)) === 0);
});

test('CSV audience creates Grow contacts, but marketing still needs opt-in; an empty audience is refused', async () => {
  const b = (await asA('POST', '/connect-broadcasts', body({ audience: { type: 'csv', rows: [{ phone: '9811111111', name: 'Csv One' }] } }))).body.data;
  const r = await asA('POST', `/connect-broadcasts/${b.id}/send`);
  assert.equal(r.status, 422, 'the only recipient has no opt-in');
  assert.equal(r.body.error.details.code, 'EMPTY_AUDIENCE');
  const c = await db('api::contact.contact').findOne({ where: { organization: ids.orgA, phone: '+919811111111' } });
  assert.ok(c, 'contact was matched or created in Grow');
  await optIn(ids.orgA, c.id);
  assert.equal((await asA('POST', `/connect-broadcasts/${b.id}/send`)).status, 200);
  assert.equal((await B().processBatch({ orgId: ids.orgA, id: b.id })).queued, 1);
  await waitFor(async () => (await sentCount(ids.orgA)) === 0);
});

test('no external network was touched', () => {
  assert.deepEqual(external, []);
});
