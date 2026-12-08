'use strict';

/**
 * Connect C5: WhatsApp over Gupshup (mock transport, no network). Real Strapi on a throwaway SQLite DB.
 *   npm run test:connect-whatsapp   (from apps/backend)
 */
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');

const DB_REL = `.tmp/test-connect-whatsapp-${process.pid}-${Date.now()}.db`;
const DB_PATH = path.join(__dirname, '..', '..', DB_REL);
const rand = () => crypto.randomBytes(16).toString('base64');
Object.assign(process.env, {
  NODE_ENV: 'test', PLATFORM_MODE: 'saas', DATABASE_CLIENT: 'sqlite', DATABASE_FILENAME: DB_REL,
  JWT_SECRET: rand(), ADMIN_JWT_SECRET: rand(), API_TOKEN_SALT: rand(), TRANSFER_TOKEN_SALT: rand(), ENCRYPTION_KEY: rand(),
  APP_KEYS: [rand(), rand()].join(','), CACHE_API_ENABLED: 'false', CONNECT_CREDENTIALS_KEY: crypto.randomBytes(32).toString('base64'),
  GUPSHUP_TRANSPORT: 'mock', AI_PROVIDER: 'mock', AI_EMBEDDINGS_PROVIDER: 'hash',
});
delete process.env.REDIS_URL;
delete process.env.GUPSHUP_API_KEY;

let app;
let base;
const ids = {};
const realLog = console.log;
if (!process.env.TEST_VERBOSE) console.log = () => {};

const SECRET = 'whsec_' + crypto.randomBytes(12).toString('hex');
const SIG_SECRET = 'sig_' + crypto.randomBytes(12).toString('hex');
const API_KEY = 'gs_key_' + crypto.randomBytes(12).toString('hex');
const wa = () => require('../../src/utils/connect-whatsapp');
const gs = () => require('../../src/utils/connect-whatsapp/gupshup');

async function api(method, url, { token, body, org, headers = {}, rawBody } = {}) {
  const res = await fetch(`${base}/api${url}`, {
    method,
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}), ...(org ? { 'X-Organization-Id': String(org) } : {}), ...headers },
    body: rawBody ?? (body ? JSON.stringify(body) : undefined),
  });
  let json = null;
  try { json = await res.json(); } catch { /* empty */ }
  return { status: res.status, body: json };
}
const asA = (m, u, b) => api(m, u, { token: ids.jwtA, org: ids.orgA, body: b });
const create = (uid, data) => app.entityService.create(uid, { data });
const db = (uid) => app.db.query(uid);

/** Posts a Gupshup callback to the channel webhook. */
function hook(payload, { channel = ids.chA, secret = SECRET, sign = true } = {}) {
  const raw = JSON.stringify(payload);
  const headers = sign ? { 'x-gupshup-signature': crypto.createHmac('sha256', SIG_SECRET).update(raw).digest('hex') } : {};
  return api('POST', `/connect-whatsapp/webhook/${channel}/${secret}`, { rawBody: raw, headers });
}
const inboundText = (id, phone, text, extra = {}) => ({ app: 'WfApp', timestamp: Date.now(), version: 2, type: 'message', payload: { id, source: phone, type: 'text', payload: { text }, sender: { phone, name: 'Asha Rao' }, ...extra } });
const statusEv = (id, type, payload = {}) => ({ app: 'WfApp', timestamp: Date.now(), version: 2, type: 'message-event', payload: { id, gsId: `gs-${id}`, type, destination: '919876543210', payload: { ts: Math.floor(Date.now() / 1000), ...payload } } });

async function waitFor(fn, ms = 4000) {
  const end = Date.now() + ms;
  for (;;) {
    const v = await fn();
    if (v) return v;
    if (Date.now() > end) throw new Error('timed out waiting');
    await new Promise((r) => setTimeout(r, 40));
  }
}
let calls;
const sendJson = (c) => JSON.parse(c.form.message);

before(async () => {
  const { createStrapi, compileStrapi } = require('@strapi/strapi');
  app = await createStrapi(await compileStrapi()).load();
  app.server.mount();
  await new Promise((r) => app.server.httpServer.listen(0, '127.0.0.1', r));
  base = `http://127.0.0.1:${app.server.httpServer.address().port}`;
  const { addMember } = require('../../src/utils/saas-org');
  const { encryptCredentials } = require('../../src/utils/connect-crypto');
  const appOf = async (slug, name) => {
    const [a] = await app.entityService.findMany('api::app.app', { filters: { slug }, limit: 1 });
    return a || create('api::app.app', { name, slug });
  };
  const apps = [await appOf('connect', 'Connect'), await appOf('crm', 'Grow')];
  const credentials = { apiKey: API_KEY, appName: 'WfApp', sourceNumber: '919800000000', webhookSecret: SECRET, signatureSecret: SIG_SECRET };
  for (const key of ['A', 'B']) {
    const org = await create('api::organization.organization', { name: `Org ${key}`, slug: `wa-${key.toLowerCase()}-${Date.now()}` });
    ids[`org${key}`] = org.id;
    for (const a of apps) await create('api::subscription.subscription', { organization: org.id, app: a.id, status: 'active', planCode: 'free', startDate: new Date() });
    const u = await app.plugin('users-permissions').service('user').add({ username: `wa${key}${Date.now()}`, email: `wa${key.toLowerCase()}@wa.test`, firstName: key, password: 'Passw0rd!x', confirmed: true, provider: 'local' });
    await addMember(app, { orgId: org.id, userId: u.id, role: 'Admin' });
    ids[`jwt${key}`] = app.plugin('users-permissions').service('jwt').issue({ id: u.id });
    const I = require('../../src/utils/connect-inbox');
    const ch = await create('api::connect.channel', { name: `WA ${key}`, type: 'whatsapp', provider: 'gupshup', externalId: `98000000${key === 'A' ? '01' : '02'}`, status: 'active', organization: org.id, ...I.credentialColumns(credentials, encryptCredentials) });
    ids[`ch${key}`] = ch.id;
  }
});

after(async () => {
  console.log = realLog;
  if (app) await app.destroy();
  for (const s of ['', '-journal', '-wal', '-shm']) fs.rmSync(DB_PATH + s, { force: true });
});

test('webhook: wrong secret / channel / signature are all a bare 404; correct one is accepted', async () => {
  const p = inboundText('wamid-auth-1', '919876543210', 'hi');
  assert.equal((await hook(p, { secret: 'nope' })).status, 404);
  assert.equal((await hook(p, { channel: 999999 })).status, 404);
  assert.equal((await hook(p, { channel: 'abc' })).status, 404);
  assert.equal((await hook(p, { sign: false })).status, 404, 'channel has a signature secret: unsigned is refused');
  const bad = await api('POST', `/connect-whatsapp/webhook/${ids.chA}/${SECRET}`, { rawBody: JSON.stringify(p), headers: { 'x-gupshup-signature': 'sha256=' + 'a'.repeat(64) } });
  assert.equal(bad.status, 404);
  assert.equal((await api('GET', `/connect-whatsapp/webhook/${ids.chA}/wrong`)).status, 404);
  assert.equal((await api('GET', `/connect-whatsapp/webhook/${ids.chA}/${SECRET}`)).status, 200, 'URL check');
  assert.equal((await db('api::connect.message').count({ where: { providerMessageId: 'wamid-auth-1' } })), 0, 'nothing stored for refused calls');
  const ok = await hook(p);
  assert.equal(ok.status, 200);
  assert.equal(ok.body.duplicate, false);
  // a secret from another channel never opens this one
  assert.equal((await hook(p, { channel: ids.chB, secret: 'x' })).status, 404);
});

test('inbound text flows through the inbox pipeline: contact, conversation, lastInboundAt, duplicates ignored', async () => {
  const p = inboundText('wamid-in-1', '919876543210', 'Hello, pricing?');
  const first = await hook(p);
  assert.equal(first.status, 200);
  const again = await hook(p);
  assert.equal(again.body.duplicate, true, 'retried webhook is idempotent');
  const msgs = await db('api::connect.message').findMany({ where: { providerMessageId: 'wamid-in-1' }, populate: { conversation: { populate: { contact: true } } } });
  assert.equal(msgs.length, 1);
  assert.equal(msgs[0].direction, 'inbound');
  assert.equal(msgs[0].body, 'Hello, pricing?');
  const conv = await db('api::connect.conversation').findOne({ where: { id: msgs[0].conversation.id } });
  assert.ok(conv.lastInboundAt, 'service window anchor stored');
  assert.equal(conv.unreadCount, 2, 'wamid-auth-1 and wamid-in-1 share the contact conversation');
  assert.equal(msgs[0].conversation.contact.phone, '+919876543210');
  ids.conv = conv.id;
  ids.contact = msgs[0].conversation.contact.id;
  // tenant: org B has nothing
  assert.equal(await db('api::connect.message').count({ where: { organization: ids.orgB } }), 0);
});

test('inbound media, location, button reply and unsupported types are mapped', async () => {
  const phone = '919876543210';
  await hook(inboundText('wamid-img', phone, '', { type: 'image', payload: { url: 'https://cdn.example/a.jpg', caption: 'Receipt', contentType: 'image/jpeg' } }));
  await hook(inboundText('wamid-doc', phone, '', { type: 'file', payload: { url: 'https://cdn.example/a.pdf', name: 'quote.pdf', contentType: 'application/pdf' } }));
  await hook(inboundText('wamid-ptt', phone, '', { type: 'audio', payload: { url: 'https://cdn.example/a.ogg' } }));
  await hook(inboundText('wamid-loc', phone, '', { type: 'location', payload: { latitude: 18.52, longitude: 73.85 } }));
  await hook(inboundText('wamid-btn', phone, '', { type: 'button_reply', payload: { id: 'yes', title: 'Yes please' } }));
  await hook(inboundText('wamid-weird', phone, '', { type: 'something_new', payload: {} }));
  const get = (id) => db('api::connect.message').findOne({ where: { providerMessageId: id } });
  const img = await get('wamid-img');
  assert.equal(img.type, 'media');
  assert.equal(img.media.kind, 'image');
  assert.equal(img.body, 'Receipt');
  assert.equal((await get('wamid-doc')).media.filename, 'quote.pdf');
  assert.equal((await get('wamid-ptt')).media.kind, 'audio');
  const loc = await get('wamid-loc');
  assert.equal(loc.interactive.kind, 'location');
  assert.equal(loc.interactive.latitude, 18.52);
  const btn = await get('wamid-btn');
  assert.equal(btn.type, 'interactive');
  assert.equal(btn.body, 'Yes please');
  assert.equal(btn.interactive.id, 'yes');
  assert.equal((await get('wamid-weird')).body, '[Unsupported message]');
  assert.equal((await hook({ type: 'user-event', payload: {} })).body.ignored, 'user-event');
});

test('outbound text inside the 24h window is sent through the transport and gets a provider id', async () => {
  const transport = gs().createMockTransport();
  gs().setTransport(transport);
  const r = await asA('POST', `/conversations/${ids.conv}/messages`, { type: 'text', body: 'Hi Asha, here are the plans.' });
  assert.equal(r.status, 201);
  assert.equal(r.body.data.status, 'queued', 'API answers immediately');
  const msg = await waitFor(async () => { const m = await db('api::connect.message').findOne({ where: { id: r.body.data.id } }); return m.status === 'sent' && m; });
  assert.match(msg.providerMessageId, /^mock-gs-/);
  assert.equal(transport.calls.length, 1);
  const c = transport.calls[0];
  assert.equal(c.url, 'https://api.gupshup.io/wa/api/v1/msg');
  assert.equal(c.form.destination, '919876543210');
  assert.equal(c.form.source, '919800000000');
  assert.deepEqual(sendJson(c), { type: 'text', text: 'Hi Asha, here are the plans.' });
  assert.equal(c.headers.apikey, '[redacted]', 'recorded call never keeps the key');
  assert.ok(!JSON.stringify(c).includes(API_KEY));
  ids.out1 = msg;
});

test('delivery / read / failed callbacks move the status forward only, duplicates and out-of-order are harmless', async () => {
  const pid = ids.out1.providerMessageId;
  const status = async () => (await db('api::connect.message').findOne({ where: { id: ids.out1.id } })).status;
  assert.equal((await hook(statusEv(pid, 'delivered'))).body.applied, true);
  assert.equal(await status(), 'delivered');
  assert.equal((await hook(statusEv(pid, 'delivered'))).body.applied, false, 'duplicate');
  assert.equal((await hook(statusEv(pid, 'read'))).body.applied, true);
  assert.equal((await hook(statusEv(pid, 'delivered'))).body.applied, false, 'late delivered after read');
  assert.equal((await hook(statusEv(pid, 'sent'))).body.applied, false);
  assert.equal(await status(), 'read');
  assert.equal((await hook(statusEv(pid, 'failed', { code: 1, reason: 'late' }))).body.applied, false, 'a read message never becomes failed');
  assert.equal((await hook(statusEv('unknown-id', 'delivered'))).body.matched, false);
  // another org's channel cannot touch this message even with the same provider id
  const other = await hook(statusEv(pid, 'failed'), { channel: ids.chB });
  assert.equal(other.status, 200);
  assert.equal(other.body.matched, false);
  assert.equal(await status(), 'read');
});

test('a failed callback stores the reason', async () => {
  gs().setTransport(gs().createMockTransport());
  const r = await asA('POST', `/conversations/${ids.conv}/messages`, { type: 'text', body: 'second' });
  const m = await waitFor(async () => { const x = await db('api::connect.message').findOne({ where: { id: r.body.data.id } }); return x.status === 'sent' && x; });
  await hook(statusEv(m.providerMessageId, 'failed', { code: 131026, reason: 'Message undeliverable' }));
  const after = await db('api::connect.message').findOne({ where: { id: m.id } });
  assert.equal(after.status, 'failed');
  assert.equal(after.errorMessage, 'Message undeliverable');
});

test('a status callback that beats the send response is applied once the provider id is stored', async () => {
  gs().setTransport(async () => {
    const id = 'early-' + crypto.randomBytes(4).toString('hex');
    ids.earlyId = id;
    await hook(statusEv(id, 'delivered'));
    return { status: 200, body: { status: 'submitted', messageId: id } };
  });
  const r = await asA('POST', `/conversations/${ids.conv}/messages`, { type: 'text', body: 'race' });
  const m = await waitFor(async () => { const x = await db('api::connect.message').findOne({ where: { id: r.body.data.id } }); return x.status === 'delivered' && x; });
  assert.equal(m.providerMessageId, ids.earlyId);
});

test('outside the 24h window free-form is refused (422) and a template goes through', async () => {
  const transport = gs().createMockTransport();
  gs().setTransport(transport);
  await db('api::connect.conversation').update({ where: { id: ids.conv }, data: { lastInboundAt: new Date(Date.now() - 25 * 3600 * 1000) } });
  const conv = await asA('GET', `/conversations/${ids.conv}`);
  assert.equal(conv.body.data.serviceWindow.open, false);
  assert.equal(conv.body.data.serviceWindow.required, true);
  for (const m of [{ type: 'text', body: 'free form' }, { type: 'media', media: { kind: 'image', url: 'https://cdn.example/x.jpg' } }]) {
    const r = await asA('POST', `/conversations/${ids.conv}/messages`, m);
    assert.equal(r.status, 422);
    assert.equal(r.body.error.details.code, 'WINDOW_CLOSED');
    assert.equal(r.body.error.details.templateRequired, true);
  }
  assert.equal(transport.calls.length, 0);
  const before = await db('api::connect.message').count({ where: { conversation: ids.conv } });
  const bad = await asA('POST', `/conversations/${ids.conv}/messages`, { type: 'template', template: { name: 'order_update', category: 'utility', params: ['A1'] } });
  assert.equal(bad.status, 201, 'queued');
  const failed = await waitFor(async () => { const x = await db('api::connect.message').findOne({ where: { id: bad.body.data.id } }); return x.status === 'failed' && x; });
  assert.match(failed.errorMessage, /template\.id/);
  assert.equal(await db('api::connect.message').count({ where: { conversation: ids.conv } }), before + 1);
  const ok = await asA('POST', `/conversations/${ids.conv}/messages`, { type: 'template', template: { id: 'tpl-123', name: 'order_update', category: 'utility', params: ['A1', 'Tomorrow'] } });
  assert.equal(ok.status, 201);
  await waitFor(async () => (await db('api::connect.message').findOne({ where: { id: ok.body.data.id } })).status === 'sent');
  const c = transport.calls[0];
  assert.equal(c.url, 'https://api.gupshup.io/wa/api/v1/template/msg');
  assert.deepEqual(JSON.parse(c.form.template), { id: 'tpl-123', params: ['A1', 'Tomorrow'] });
  // a new inbound message reopens the window
  await hook(inboundText('wamid-reopen', '919876543210', 'back again'));
  assert.equal((await asA('GET', `/conversations/${ids.conv}`)).body.data.serviceWindow.open, true);
  assert.equal((await asA('POST', `/conversations/${ids.conv}/messages`, { type: 'text', body: 'welcome back' })).status, 201);
});

test('outbound media is sent with its kind, caption and https url; bad media is rejected without a call', async () => {
  const transport = gs().createMockTransport();
  gs().setTransport(transport);
  const img = await asA('POST', `/conversations/${ids.conv}/messages`, { type: 'media', body: 'Our brochure', media: { kind: 'document', url: 'https://cdn.example/b.pdf', filename: 'brochure.pdf' } });
  assert.equal(img.status, 201);
  await waitFor(async () => (await db('api::connect.message').findOne({ where: { id: img.body.data.id } })).status === 'sent');
  assert.deepEqual(sendJson(transport.calls[0]), { type: 'file', url: 'https://cdn.example/b.pdf', filename: 'brochure.pdf', caption: 'Our brochure' });
  const http = await asA('POST', `/conversations/${ids.conv}/messages`, { type: 'media', media: { kind: 'image', url: 'http://insecure.example/x.jpg' } });
  const m = await waitFor(async () => { const x = await db('api::connect.message').findOne({ where: { id: http.body.data.id } }); return x.status === 'failed' && x; });
  assert.match(m.errorMessage, /https/);
  assert.equal(transport.calls.length, 1);
});

test('transient provider errors are retried with backoff; permanent ones fail at once', async () => {
  let n = 0;
  gs().setTransport(async () => (++n === 1 ? { status: 503, body: { message: 'upstream down' } } : { status: 200, body: { status: 'submitted', messageId: `retry-ok-${n}` } }));
  const r = await asA('POST', `/conversations/${ids.conv}/messages`, { type: 'text', body: 'will retry' });
  const queued = await waitFor(async () => { const x = await db('api::connect.message').findOne({ where: { id: r.body.data.id } }); return x.attempts === 1 && x; });
  assert.equal(queued.status, 'queued');
  assert.ok(new Date(queued.nextRetryAt) > new Date(), 'backoff scheduled');
  assert.equal(await wa().retryDue(), 0, 'not due yet');
  await db('api::connect.message').update({ where: { id: queued.id }, data: { nextRetryAt: new Date(Date.now() - 1000) } });
  assert.equal(await wa().retryDue(), 1);
  const sent = await db('api::connect.message').findOne({ where: { id: queued.id } });
  assert.equal(sent.status, 'sent');
  assert.equal(sent.providerMessageId, 'retry-ok-2');
  assert.equal(await wa().retryDue(), 0, 'sent messages are never re-sent');
  // dispatching twice never sends twice
  const before = n;
  await wa().dispatch({ orgId: ids.orgA, messageId: sent.id });
  assert.equal(n, before);

  gs().setTransport(async () => ({ status: 400, body: { message: 'Invalid destination' } }));
  const bad = await asA('POST', `/conversations/${ids.conv}/messages`, { type: 'text', body: 'nope' });
  const failed = await waitFor(async () => { const x = await db('api::connect.message').findOne({ where: { id: bad.body.data.id } }); return x.status === 'failed' && x; });
  assert.equal(failed.errorMessage, 'Invalid destination');

  // retries stop after the limit
  gs().setTransport(async () => ({ status: 0, body: { message: 'network' } }));
  const loop = await asA('POST', `/conversations/${ids.conv}/messages`, { type: 'text', body: 'flaky' });
  for (let i = 0; i < wa().MAX_ATTEMPTS; i += 1) {
    await waitFor(async () => (await db('api::connect.message').findOne({ where: { id: loop.body.data.id } })).attempts > i);
    await db('api::connect.message').update({ where: { id: loop.body.data.id }, data: { nextRetryAt: new Date(Date.now() - 1000) } });
    await wa().retryDue();
  }
  const done = await db('api::connect.message').findOne({ where: { id: loop.body.data.id } });
  assert.equal(done.status, 'failed');
  assert.equal(done.attempts, wa().MAX_ATTEMPTS);
});

test('C3 consent: STOP opts the contact out, marketing templates are blocked, START restores', async () => {
  const transport = gs().createMockTransport();
  gs().setTransport(transport);
  const consent = require('../../src/utils/connect-consent');
  await hook(inboundText('wamid-stop', '919876543210', 'STOP'));
  const rec = await consent.getConsent(ids.orgA, ids.contact, 'whatsapp');
  assert.equal(rec.status, 'opted_out');
  const blocked = await asA('POST', `/conversations/${ids.conv}/messages`, { type: 'template', template: { id: 'tpl-m', name: 'promo', category: 'marketing' } });
  assert.equal(blocked.status, 403);
  assert.equal(blocked.body.error.details.code, 'CONSENT_BLOCKED');
  const free = await asA('POST', `/conversations/${ids.conv}/messages`, { type: 'text', body: 'ok' });
  assert.equal(free.status, 403, 'opted out: service messages blocked too (default policy)');
  assert.equal(transport.calls.length, 0, 'nothing reached the provider');
  await hook(inboundText('wamid-start', '919876543210', 'START'));
  assert.equal((await consent.getConsent(ids.orgA, ids.contact, 'whatsapp')).status, 'opted_in');
  assert.equal((await asA('POST', `/conversations/${ids.conv}/messages`, { type: 'text', body: 'welcome' })).status, 201);
});

test('credentials never leak: channel API shows masked fields only', async () => {
  const list = await asA('GET', '/channels');
  const dump = JSON.stringify(list.body);
  for (const secret of [API_KEY, SECRET, SIG_SECRET]) assert.ok(!dump.includes(secret));
  assert.equal(list.body.data[0].provider, 'gupshup');
  const msgs = await asA('GET', `/conversations/${ids.conv}/messages`);
  assert.ok(!JSON.stringify(msgs.body).includes('dedupeKey'));
});

test('adapter unit: request shapes and webhook parsing', () => {
  const g = gs();
  const creds = { apiKey: 'k', sourceNumber: '+91 98000 00000', appName: 'App' };
  const t = g.buildSendRequest({ creds, destination: '+91 98765 43210', message: { type: 'text', body: 'x' } });
  assert.equal(t.form.destination, '919876543210');
  assert.equal(t.form['src.name'], 'App');
  assert.throws(() => g.buildSendRequest({ creds: {}, destination: '919876543210', message: { type: 'text', body: 'x' } }), /API key/);
  assert.throws(() => g.buildSendRequest({ creds, destination: '12', message: { type: 'text', body: 'x' } }), /recipient/);
  assert.equal(g.buildSendRequest({ creds, destination: '919876543210', message: { type: 'media', media: { kind: 'image', url: 'https://a/b.jpg' } } }).form.message.includes('originalUrl'), true);
  assert.deepEqual(g.parseWebhook(statusEv('abc', 'enqueued')).status, 'queued');
  assert.equal(g.parseWebhook(null).kind, 'ignored');
  assert.equal(g.parseWebhook(statusEv('abc', 'failed', { code: 7 })).errorMessage, 'Delivery failed (code 7)');
  assert.equal(g.verifyWebhook({ creds: { webhookSecret: 's' }, urlSecret: 's' }), true);
  assert.equal(g.verifyWebhook({ creds: { webhookSecret: '' }, urlSecret: '' }), false, 'an empty secret never verifies');
  assert.throws(() => g.parseSendResponse({ status: 429, body: {} }), (e) => e.transient === true);
  assert.throws(() => g.parseSendResponse({ status: 400, body: { message: 'bad' } }), (e) => e.transient === false);
});
