'use strict';

/**
 * Connect C4: WhatsApp number onboarding (Gupshup provider, mock transport only, no network).
 *   npm run test:connect-onboarding   (from apps/backend)
 */
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');

const DB_REL = `.tmp/test-connect-onboarding-${process.pid}-${Date.now()}.db`;
const DB_PATH = path.join(__dirname, '..', '..', DB_REL);
const rand = () => crypto.randomBytes(16).toString('base64');
Object.assign(process.env, {
  NODE_ENV: 'test', PLATFORM_MODE: 'saas', DATABASE_CLIENT: 'sqlite', DATABASE_FILENAME: DB_REL,
  JWT_SECRET: rand(), ADMIN_JWT_SECRET: rand(), API_TOKEN_SALT: rand(), TRANSFER_TOKEN_SALT: rand(), ENCRYPTION_KEY: rand(),
  APP_KEYS: [rand(), rand()].join(','), CACHE_API_ENABLED: 'false', CONNECT_CREDENTIALS_KEY: crypto.randomBytes(32).toString('base64'),
  GUPSHUP_TRANSPORT: 'mock', AI_PROVIDER: 'mock', AI_EMBEDDINGS_PROVIDER: 'hash', PUBLIC_URL: 'https://api.example.test',
});
delete process.env.REDIS_URL;
delete process.env.GUPSHUP_API_KEY;

let app;
let base;
const ids = {};
const realLog = console.log;
if (!process.env.TEST_VERBOSE) console.log = () => {};

const API_KEY = 'gs_key_' + crypto.randomBytes(12).toString('hex');
const gs = () => require('../../src/utils/connect-whatsapp/gupshup');
const form = (over = {}) => ({ appName: 'WfApp', apiKey: API_KEY, sourceNumber: '+91 98000 00123', ...over });

async function api(method, url, { token, body, org, rawBody, headers = {} } = {}) {
  const res = await fetch(`${base}/api${url}`, {
    method,
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}), ...(org ? { 'X-Organization-Id': String(org) } : {}), ...headers },
    body: rawBody ?? (body ? JSON.stringify(body) : undefined),
  });
  let json = null;
  let text = '';
  try { text = await res.text(); json = JSON.parse(text); } catch { /* empty */ }
  return { status: res.status, body: json, text };
}
const asAdmin = (m, u, b) => api(m, u, { token: ids.jwtA, org: ids.orgA, body: b });
const asAgent = (m, u, b) => api(m, u, { token: ids.jwtAgent, org: ids.orgA, body: b });
const asOther = (m, u, b) => api(m, u, { token: ids.jwtB, org: ids.orgB, body: b });
const create = (uid, data) => app.entityService.create(uid, { data });
const db = (uid) => app.db.query(uid);
const waitFor = async (fn, ms = 3000) => {
  const end = Date.now() + ms;
  for (;;) {
    const v = await fn();
    if (v) return v;
    if (Date.now() > end) throw new Error('timed out waiting');
    await new Promise((r) => setTimeout(r, 40));
  }
};
let calls;

before(async () => {
  const { createStrapi, compileStrapi } = require('@strapi/strapi');
  app = await createStrapi(await compileStrapi()).load();
  app.server.mount();
  await new Promise((r) => app.server.httpServer.listen(0, '127.0.0.1', r));
  base = `http://127.0.0.1:${app.server.httpServer.address().port}`;
  const { addMember } = require('../../src/utils/saas-org');
  const appOf = async (slug, name) => {
    const [a] = await app.entityService.findMany('api::app.app', { filters: { slug }, limit: 1 });
    return a || create('api::app.app', { name, slug });
  };
  const connect = await appOf('connect', 'Connect');
  const mkUser = async (key, orgKey, role) => {
    const u = await app.plugin('users-permissions').service('user').add({ username: `ob${key}${Date.now()}`, email: `ob${key.toLowerCase()}@ob.test`, firstName: key, password: 'Passw0rd!x', confirmed: true, provider: 'local' });
    await addMember(app, { orgId: ids[`org${orgKey}`], userId: u.id, role });
    ids[`jwt${key}`] = app.plugin('users-permissions').service('jwt').issue({ id: u.id });
  };
  for (const key of ['A', 'B']) {
    const org = await create('api::organization.organization', { name: `Org ${key}`, slug: `ob-${key.toLowerCase()}-${Date.now()}` });
    ids[`org${key}`] = org.id;
    await create('api::subscription.subscription', { organization: org.id, app: connect.id, status: 'active', planCode: 'free', startDate: new Date() });
  }
  await mkUser('A', 'A', 'Admin');
  await mkUser('B', 'B', 'Admin');
  await mkUser('Agent', 'A', 'Member');
  const g = gs();
  calls = [];
  g.setTransport(async (req) => { calls.push(req); return { status: 200, body: { status: 'success', templates: [{ id: 't1' }, { id: 't2' }] } }; });
});

after(async () => {
  console.log = realLog;
  gs().setTransport(null);
  if (app) await app.destroy();
  for (const s of ['', '-journal', '-wal', '-shm']) fs.rmSync(DB_PATH + s, { force: true });
});

test('adapter: validate request is a read-only GET with the key in a header; responses map to clean errors', () => {
  const g = gs();
  const req = g.buildValidateRequest({ creds: { apiKey: 'k1', appName: 'My App', sourceNumber: '919800000123' } });
  assert.equal(req.method, 'GET');
  assert.match(req.url, /\/wa\/api\/v1\/template\/list\/My%20App$/);
  assert.equal(req.headers.apikey, 'k1');
  assert.throws(() => g.buildValidateRequest({ creds: { appName: 'a', sourceNumber: '919800000123' } }), { code: 'NOT_CONFIGURED' });
  assert.deepEqual(g.parseValidateResponse({ status: 200, body: { status: 'success', templates: [1, 2, 3] } }), { ok: true, templates: 3 });
  assert.throws(() => g.parseValidateResponse({ status: 401, body: {} }), { code: 'INVALID_CREDENTIALS' });
  assert.throws(() => g.parseValidateResponse({ status: 404, body: {} }), { code: 'APP_NOT_FOUND' });
  assert.throws(() => g.parseValidateResponse({ status: 503, body: {} }), (e) => e.code === 'PROVIDER_UNAVAILABLE' && e.transient === true);
  assert.throws(() => g.parseValidateResponse({ status: 0, body: {} }), { code: 'PROVIDER_UNAVAILABLE' });
});

test('status lists providers (Gupshup available, Meta direct not built) and starts empty', async () => {
  const r = await asAdmin('GET', '/connect-whatsapp/status');
  assert.equal(r.status, 200);
  assert.equal(r.body.data.mode, 'mock');
  assert.equal(r.body.data.publicUrlConfigured, true);
  const p = Object.fromEntries(r.body.data.providers.map((x) => [x.provider, x]));
  assert.equal(p.gupshup.available, true);
  assert.equal(p.meta_cloud.available, false);
  assert.deepEqual(r.body.data.channels, []);
});

test('validate: checks credentials with the provider through the transport, stores nothing', async () => {
  calls.length = 0;
  const r = await asAdmin('POST', '/connect-whatsapp/validate', { credentials: form() });
  assert.equal(r.status, 200);
  assert.equal(r.body.data.ok, true);
  assert.equal(r.body.data.number, '+919800000123');
  assert.equal(r.body.data.templates, 2);
  assert.equal(calls.length, 1);
  assert.equal(await db('api::connect.channel').count({ where: { organization: ids.orgA } }), 0);
  assert.ok(!r.text.includes(API_KEY), 'key never echoed');
});

test('validate: bad input and rejected credentials give clean 4xx errors', async () => {
  assert.equal((await asAdmin('POST', '/connect-whatsapp/validate', { credentials: form({ apiKey: '' }) })).status, 400);
  const badNum = await asAdmin('POST', '/connect-whatsapp/validate', { credentials: form({ sourceNumber: '12' }) });
  assert.equal(badNum.status, 400);
  assert.equal(badNum.body.error.details.code, 'BAD_NUMBER');
  const meta = await asAdmin('POST', '/connect-whatsapp/validate', { provider: 'meta_cloud', credentials: form() });
  assert.equal(meta.status, 400);
  assert.equal(meta.body.error.details.code, 'PROVIDER_UNAVAILABLE');
  assert.equal((await asAdmin('POST', '/connect-whatsapp/validate', { provider: 'nope', credentials: form() })).status, 400);
  const g = gs();
  g.setTransport(async () => ({ status: 401, body: { message: 'Authentication Failed' } }));
  const rej = await asAdmin('POST', '/connect-whatsapp/validate', { credentials: form() });
  assert.equal(rej.status, 422);
  assert.equal(rej.body.error.details.code, 'INVALID_CREDENTIALS');
  g.setTransport(async () => ({ status: 0, body: null }));
  assert.equal((await asAdmin('POST', '/connect-whatsapp/validate', { credentials: form() })).status, 503);
  g.setTransport(async () => ({ status: 200, body: { status: 'success', templates: [] } }));
});

test('connect: validates, stores encrypted credentials, returns webhook URL + secret once, never the API key', async () => {
  const r = await asAdmin('POST', '/connect-whatsapp/channels', { name: 'Sales line', credentials: form({ signatureSecret: 'sig-secret-value' }) });
  assert.equal(r.status, 201, r.text);
  const { channel, webhook } = r.body.data;
  ids.ch = channel.id;
  assert.equal(channel.provider, 'gupshup');
  assert.equal(channel.number, '+919800000123');
  assert.equal(channel.state, 'awaiting_webhook');
  assert.equal(channel.health.state, 'ok');
  assert.equal(channel.health.templates, 0);
  assert.equal(channel.webhook.signed, true);
  assert.match(webhook.url, new RegExp(`^https://api\\.example\\.test/api/connect-whatsapp/webhook/${channel.id}/[A-Za-z0-9_-]{20,}$`));
  assert.ok(webhook.secret && webhook.url.endsWith(webhook.secret));
  ids.secret = webhook.secret;
  assert.ok(!r.text.includes(API_KEY) && !r.text.includes('sig-secret-value'), 'provider key and signing secret never returned');
  const row = await db('api::connect.channel').findOne({ where: { id: channel.id } });
  assert.ok(row.credentialsEncrypted.startsWith('v1.'));
  assert.ok(!row.credentialsEncrypted.includes(API_KEY));
  assert.equal(row.externalId, '919800000123');
  assert.equal(row.organization, undefined, 'plain findOne does not populate');
  const { decryptCredentials } = require('../../src/utils/connect-crypto');
  const creds = decryptCredentials(row.credentialsEncrypted);
  assert.equal(creds.apiKey, API_KEY);
  assert.equal(creds.webhookSecret, ids.secret);
  assert.ok(!JSON.stringify(row.credentialsMeta).includes(API_KEY), 'masked hints only');
});

test('connect: same number cannot be added twice, not even by another org (no org leak)', async () => {
  const dup = await asAdmin('POST', '/connect-whatsapp/channels', { credentials: form() });
  assert.equal(dup.status, 409);
  const other = await asOther('POST', '/connect-whatsapp/channels', { credentials: form() });
  assert.equal(other.status, 409);
  assert.ok(!other.text.includes('Org A'));
});

test('connect: the new channel works with the C5 webhook; first callback flips status to Connected', async () => {
  const hit = async (secret, payload) => api('POST', `/connect-whatsapp/webhook/${ids.ch}/${secret}`, {
    rawBody: JSON.stringify(payload),
    headers: { 'x-gupshup-signature': crypto.createHmac('sha256', 'sig-secret-value').update(JSON.stringify(payload)).digest('hex') },
  });
  const payload = { app: 'WfApp', timestamp: Date.now(), version: 2, type: 'message', payload: { id: 'wamid-ob-1', source: '919876543210', type: 'text', payload: { text: 'hi' }, sender: { phone: '919876543210', name: 'Asha' } } };
  assert.equal((await hit('wrong', payload)).status, 404);
  const before = (await asAdmin('GET', '/connect-whatsapp/status')).body.data.channels[0];
  assert.equal(before.lastWebhookAt, null);
  assert.equal((await hit(ids.secret, payload)).status, 200);
  const after = await waitFor(async () => {
    const c = (await asAdmin('GET', '/connect-whatsapp/status')).body.data.channels[0];
    return c.lastWebhookAt ? c : null;
  });
  assert.equal(after.state, 'live');
  assert.equal(await db('api::connect.message').count({ where: { providerMessageId: 'wamid-ob-1' } }), 1);
});

test('webhook info: Admin/Owner only, includes setup steps; status list never contains the secret', async () => {
  const info = await asAdmin('GET', `/connect-whatsapp/channels/${ids.ch}/webhook`);
  assert.equal(info.status, 200);
  assert.equal(info.body.data.secret, ids.secret);
  assert.equal(info.body.data.signed, true);
  assert.ok(info.body.data.instructions.length >= 3);
  assert.equal((await asAgent('GET', `/connect-whatsapp/channels/${ids.ch}/webhook`)).status, 403);
  assert.equal((await asOther('GET', `/connect-whatsapp/channels/${ids.ch}/webhook`)).status, 404, 'other org cannot see it');
  const list = await asAgent('GET', '/connect-whatsapp/status');
  assert.equal(list.status, 200, 'agents can read health');
  assert.ok(!list.text.includes(ids.secret) && !list.text.includes(API_KEY));
});

test('permissions: agents cannot connect, validate, check, disconnect or rotate; other orgs see nothing', async () => {
  assert.equal((await asAgent('POST', '/connect-whatsapp/channels', { credentials: form({ sourceNumber: '919800000777' }) })).status, 403);
  assert.equal((await asAgent('POST', '/connect-whatsapp/validate', { credentials: form() })).status, 403);
  for (const a of ['check', 'disconnect', 'rotate-secret']) assert.equal((await asAgent('POST', `/connect-whatsapp/channels/${ids.ch}/${a}`)).status, 403, a);
  assert.equal((await api('GET', '/connect-whatsapp/status')).status, 401, 'anonymous');
  assert.deepEqual((await asOther('GET', '/connect-whatsapp/status')).body.data.channels, []);
  for (const a of ['check', 'disconnect', 'rotate-secret']) assert.equal((await asOther('POST', `/connect-whatsapp/channels/${ids.ch}/${a}`)).status, 404, a);
  assert.equal((await asAdmin('POST', '/connect-whatsapp/channels/abc/check')).status, 404);
});

test('health check: ok keeps it active; invalid credentials mark error; an outage does not', async () => {
  const g = gs();
  const ok = await asAdmin('POST', `/connect-whatsapp/channels/${ids.ch}/check`);
  assert.equal(ok.body.data.health.state, 'ok');
  assert.equal(ok.body.data.status, 'active');
  g.setTransport(async () => ({ status: 503, body: {} }));
  const outage = await asAdmin('POST', `/connect-whatsapp/channels/${ids.ch}/check`);
  assert.equal(outage.body.data.health.errorCode, 'PROVIDER_UNAVAILABLE');
  assert.equal(outage.body.data.status, 'active', 'transient failure does not disable the channel');
  g.setTransport(async () => ({ status: 403, body: {} }));
  const bad = await asAdmin('POST', `/connect-whatsapp/channels/${ids.ch}/check`);
  assert.equal(bad.body.data.status, 'error');
  assert.equal(bad.body.data.state, 'error');
  assert.equal(bad.body.data.health.errorCode, 'INVALID_CREDENTIALS');
  g.setTransport(async () => ({ status: 200, body: { status: 'success', templates: [] } }));
  const healed = await asAdmin('POST', `/connect-whatsapp/channels/${ids.ch}/check`);
  assert.equal(healed.body.data.status, 'active');
  assert.equal(healed.body.data.health.state, 'ok');
});

test('rotate secret: old URL dies, new one works, credentials are kept', async () => {
  const r = await asAdmin('POST', `/connect-whatsapp/channels/${ids.ch}/rotate-secret`);
  assert.equal(r.status, 200);
  const next = r.body.data.webhook.secret;
  assert.notEqual(next, ids.secret);
  assert.equal((await api('GET', `/connect-whatsapp/webhook/${ids.ch}/${ids.secret}`)).status, 404);
  assert.equal((await api('GET', `/connect-whatsapp/webhook/${ids.ch}/${next}`)).status, 200);
  assert.equal(r.body.data.channel.lastWebhookAt, null);
  ids.secret = next;
  const { decryptCredentials } = require('../../src/utils/connect-crypto');
  assert.equal(decryptCredentials((await db('api::connect.channel').findOne({ where: { id: ids.ch } })).credentialsEncrypted).apiKey, API_KEY);
});

test('disconnect: webhook stops, credentials wiped, conversations kept; reconnect needs the same number and issues a new secret', async () => {
  const msgs = await db('api::connect.message').count({ where: { organization: ids.orgA } });
  const d = await asAdmin('POST', `/connect-whatsapp/channels/${ids.ch}/disconnect`);
  assert.equal(d.status, 200);
  assert.equal(d.body.data.state, 'disconnected');
  assert.equal(d.body.data.credentials.configured, false);
  const row = await db('api::connect.channel').findOne({ where: { id: ids.ch } });
  assert.equal(row.credentialsEncrypted, null);
  assert.equal(row.status, 'disabled');
  assert.equal(await db('api::connect.message').count({ where: { organization: ids.orgA } }), msgs, 'history kept');
  assert.equal((await api('GET', `/connect-whatsapp/webhook/${ids.ch}/${ids.secret}`)).status, 404);
  assert.equal((await asAdmin('POST', `/connect-whatsapp/channels/${ids.ch}/check`)).status, 409);
  assert.equal((await asAdmin('GET', `/connect-whatsapp/channels/${ids.ch}/webhook`)).status, 404, 'nothing to show');

  const wrong = await asAdmin('POST', `/connect-whatsapp/channels/${ids.ch}/reconnect`, { credentials: form({ sourceNumber: '919800000999' }) });
  assert.equal(wrong.status, 400);
  assert.equal(wrong.body.error.details.code, 'NUMBER_MISMATCH');
  gs().setTransport(async () => ({ status: 401, body: {} }));
  assert.equal((await asAdmin('POST', `/connect-whatsapp/channels/${ids.ch}/reconnect`, { credentials: form() })).status, 422);
  assert.equal((await db('api::connect.channel').findOne({ where: { id: ids.ch } })).status, 'disabled', 'failed reconnect changes nothing');
  gs().setTransport(async () => ({ status: 200, body: { status: 'success', templates: [] } }));
  const r = await asAdmin('POST', `/connect-whatsapp/channels/${ids.ch}/reconnect`, { credentials: form({ apiKey: 'gs_new_' + API_KEY }) });
  assert.equal(r.status, 200, r.text);
  assert.equal(r.body.data.channel.state, 'awaiting_webhook');
  assert.equal(r.body.data.channel.status, 'active');
  assert.notEqual(r.body.data.webhook.secret, ids.secret, 'fresh secret');
  assert.equal((await api('GET', `/connect-whatsapp/webhook/${ids.ch}/${ids.secret}`)).status, 404, 'old URL stays dead');
  assert.equal((await api('GET', `/connect-whatsapp/webhook/${ids.ch}/${r.body.data.webhook.secret}`)).status, 200);
  assert.ok(!r.text.includes(API_KEY));
});

test('no test call ever reached the network: every request went through the injected transport', () => {
  const g = gs();
  assert.equal(typeof g.getTransport(), 'function');
  for (const c of calls) assert.match(c.url, /^https:\/\/api\.gupshup\.io\//, 'only built, never sent');
});
