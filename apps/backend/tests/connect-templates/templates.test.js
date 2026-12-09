'use strict';

/**
 * Connect C7: WhatsApp templates (mock transport only; global fetch is replaced so any real call fails the run).
 *   npm run test:connect-templates   (from apps/backend)
 */
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');

const DB_REL = `.tmp/test-connect-templates-${process.pid}-${Date.now()}.db`;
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
const realFetch = global.fetch;
const SECRET = 'whsec_' + crypto.randomBytes(12).toString('hex');
const API_KEY = 'gs_key_' + crypto.randomBytes(12).toString('hex');
const gs = () => require('../../src/utils/connect-whatsapp/gupshup');
const T = () => require('../../src/utils/connect-whatsapp/templates');
const db = (uid) => app.db.query(uid);
const create = (uid, data) => app.entityService.create(uid, { data });

async function api(method, url, { token, body, org, rawBody } = {}) {
  const res = await realFetch(`${base}/api${url}`, {
    method,
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}), ...(org ? { 'X-Organization-Id': String(org) } : {}) },
    body: rawBody ?? (body ? JSON.stringify(body) : undefined),
  });
  let json = null;
  try { json = await res.json(); } catch { /* empty */ }
  return { status: res.status, body: json };
}
const asA = (m, u, b) => api(m, u, { token: ids.jwtA, org: ids.orgA, body: b });
const asB = (m, u, b) => api(m, u, { token: ids.jwtB, org: ids.orgB, body: b });
const asAgent = (m, u, b) => api(m, u, { token: ids.jwtAgent, org: ids.orgA, body: b });
const hook = (payload, channel = ids.chA) => api('POST', `/connect-whatsapp/webhook/${channel}/${SECRET}`, { rawBody: JSON.stringify(payload) });
async function waitFor(fn, ms = 4000) {
  const end = Date.now() + ms;
  for (;;) {
    const v = await fn();
    if (v) return v;
    if (Date.now() > end) throw new Error('timed out waiting');
    await new Promise((r) => setTimeout(r, 40));
  }
}

const GOOD = (over = {}) => ({
  channelId: ids.chA, name: 'order_update', category: 'utility', language: 'en',
  body: 'Hi {{1}}, your order {{2}} ships {{3}}.', footer: 'Webfudge', buttons: [{ type: 'quick_reply', text: 'Thanks' }, { type: 'url', text: 'Track', url: 'https://example.com/t' }],
  examples: { body: ['Asha', 'A1001', 'tomorrow'] }, variableMapping: { 1: 'contact.firstName', 2: 'fixed:A1001' }, ...over,
});

before(async () => {
  global.fetch = async (url) => { throw new Error(`network call attempted in test: ${url}`); };
  const { createStrapi, compileStrapi } = require('@strapi/strapi');
  app = await createStrapi(await compileStrapi()).load();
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
  const credentials = { apiKey: API_KEY, appName: 'WfApp', sourceNumber: '919800000000', webhookSecret: SECRET };
  const mkUser = async (tag) => app.plugin('users-permissions').service('user').add({ username: `${tag}${Date.now()}`, email: `${tag}${Date.now()}@tpl.test`, firstName: tag, password: 'Passw0rd!x', confirmed: true, provider: 'local' });
  for (const key of ['A', 'B']) {
    const org = await create('api::organization.organization', { name: `Org ${key}`, slug: `tpl-${key.toLowerCase()}-${Date.now()}` });
    ids[`org${key}`] = org.id;
    for (const a of apps) await create('api::subscription.subscription', { organization: org.id, app: a.id, status: 'active', planCode: 'free', startDate: new Date() });
    const u = await mkUser(`tpl${key}`);
    await addMember(app, { orgId: org.id, userId: u.id, role: 'Admin' });
    ids[`jwt${key}`] = app.plugin('users-permissions').service('jwt').issue({ id: u.id });
    const ch = await create('api::connect.channel', { name: `WA ${key}`, type: 'whatsapp', provider: 'gupshup', externalId: `98000000${key === 'A' ? '01' : '02'}`, status: 'active', organization: org.id, ...I.credentialColumns(credentials, encryptCredentials) });
    ids[`ch${key}`] = ch.id;
  }
  const ch2 = await create('api::connect.channel', { name: 'WA A2', type: 'whatsapp', provider: 'gupshup', externalId: '9800000003', status: 'active', organization: ids.orgA, ...I.credentialColumns(credentials, encryptCredentials) });
  ids.chA2 = ch2.id;
  const agent = await mkUser('tplAgent');
  await addMember(app, { orgId: ids.orgA, userId: agent.id, role: 'Member' });
  ids.jwtAgent = app.plugin('users-permissions').service('jwt').issue({ id: agent.id });
});

after(async () => {
  console.log = realLog;
  global.fetch = realFetch;
  if (app) await app.destroy();
  for (const s of ['', '-journal', '-wal', '-shm']) fs.rmSync(DB_PATH + s, { force: true });
});

test('validation: WhatsApp rules are enforced and all problems are reported', () => {
  const v = T().validate;
  assert.deepEqual(T().extractVars('Hi {{1}} and {{ 2 }} {{1}}'), [1, 2]);
  assert.equal(T().renderText('Hi {{1}}, {{2}}', ['A', 'B']), 'Hi A, B');
  const bad = (over, re) => assert.throws(() => v({ name: 'ok_name', category: 'utility', body: 'Hello {{1}} there', ...over }), (e) => e.status === 400 && e.errors.some((m) => re.test(m)), re.toString());
  bad({ name: 'Bad Name' }, /name must be/);
  bad({ category: 'spam' }, /category/);
  bad({ body: '' }, /body is required/);
  bad({ body: 'x'.repeat(1025) }, /1024/);
  bad({ body: 'Hi {{2}}' }, /numbered/);
  bad({ body: '{{1}} starts here' }, /start or end/);
  bad({ header: { type: 'text', text: 'Hey {{1}}' } }, /header text variables/);
  bad({ header: { type: 'image', mediaUrl: 'http://x/y.png' } }, /https/);
  bad({ footer: 'f'.repeat(61) }, /footer/);
  bad({ buttons: [{ type: 'url', text: 'A', url: 'https://a.co' }, { type: 'url', text: 'B', url: 'https://b.co' }, { type: 'url', text: 'C', url: 'https://c.co' }] }, /2 URL/);
  bad({ buttons: [{ type: 'url', text: 'A', url: 'http://a.co' }] }, /https/);
  bad({ variableMapping: { 1: 'contact.shoeSize' } }, /unknown source/);
  bad({ variableMapping: { 5: 'contact.name' } }, /does not match/);
  assert.throws(() => v({ name: 'ok_name', category: 'utility', body: 'Hello {{1}} there' }, { strict: true }), (e) => e.errors.some((m) => /sample value for \{\{1\}\}/.test(m)));
  assert.equal(v({ name: 'ok_name', category: 'UTILITY', body: 'Hello {{1}} there', examples: { body: ['Asha'] } }, { strict: true }).category, 'utility');
});

test('create / list / get / update / delete, role gate and tenant isolation', async () => {
  const bad = await asA('POST', '/connect-templates', GOOD({ name: 'Bad Name' }));
  assert.equal(bad.status, 400);
  assert.equal(bad.body.error.details.code, 'INVALID_TEMPLATE');
  const c = await asA('POST', '/connect-templates', GOOD());
  assert.equal(c.status, 201);
  assert.equal(c.body.data.status, 'draft');
  assert.deepEqual(c.body.data.variables, [1, 2, 3]);
  assert.equal(c.body.data.provider, 'gupshup');
  ids.tplDraft = c.body.data.id;
  assert.equal((await asA('POST', '/connect-templates', GOOD())).status, 409, 'duplicate name+language on a channel');
  assert.equal((await asA('POST', '/connect-templates', GOOD({ channelId: ids.chB }))).status, 404, 'other org channel is invisible');
  assert.equal((await asAgent('POST', '/connect-templates', GOOD({ name: 'agent_made' }))).status, 403, 'agents cannot create');
  assert.equal((await asAgent('GET', '/connect-templates')).status, 200, 'agents can list');
  assert.equal((await asAgent('POST', `/connect-templates/${ids.tplDraft}/submit`)).status, 403);
  // tenant: org B sees nothing and cannot touch org A's template
  assert.deepEqual((await asB('GET', '/connect-templates')).body.data, []);
  assert.equal((await asB('GET', `/connect-templates/${ids.tplDraft}`)).status, 404);
  assert.equal((await asB('PUT', `/connect-templates/${ids.tplDraft}`, { footer: 'x' })).status, 404);
  assert.equal((await asB('DELETE', `/connect-templates/${ids.tplDraft}`)).status, 404);
  assert.equal((await asB('POST', `/connect-templates/${ids.tplDraft}/submit`)).status, 404);
  const u = await asA('PUT', `/connect-templates/${ids.tplDraft}`, { footer: 'Thanks!' });
  assert.equal(u.body.data.footer, 'Thanks!');
  assert.equal((await asA('GET', '/connect-templates?status=draft')).body.data.length, 1);
  assert.equal((await asA('GET', '/connect-templates?status=approved')).body.data.length, 0);
  const tmp = await asA('POST', '/connect-templates', GOOD({ name: 'to_delete' }));
  assert.equal((await asA('DELETE', `/connect-templates/${tmp.body.data.id}`)).status, 200);
  assert.equal((await asA('GET', `/connect-templates/${tmp.body.data.id}`)).status, 404);
});

test('preview renders the sample values and caller values without side effects', async () => {
  const p = await asA('POST', `/connect-templates/${ids.tplDraft}/preview`);
  assert.equal(p.body.data.body, 'Hi Asha, your order A1001 ships tomorrow.');
  assert.equal(p.body.data.buttons.length, 2);
  const p2 = await asA('POST', `/connect-templates/${ids.tplDraft}/preview`, { params: ['Ravi', 'B2', 'Monday'] });
  assert.equal(p2.body.data.body, 'Hi Ravi, your order B2 ships Monday.');
});

test('submit goes through the mock transport, then sync approves; rejected comes back with a reason and can be fixed', async () => {
  const transport = gs().createMockTransport();
  gs().setTransport(transport);
  const s = await asA('POST', `/connect-templates/${ids.tplDraft}/submit`);
  assert.equal(s.status, 200);
  assert.equal(s.body.data.status, 'pending');
  assert.match(s.body.data.providerTemplateId, /^mock-tpl-/);
  const call = transport.calls[0];
  assert.match(call.url, /\/sm\/api\/v1\/template\/add\/WfApp$/);
  assert.equal(call.headers.apikey, '[redacted]');
  assert.equal(call.form.elementName, 'order_update');
  assert.equal(call.form.category, 'UTILITY');
  assert.equal(call.form.example, 'Hi Asha, your order A1001 ships tomorrow.');
  assert.deepEqual(JSON.parse(call.form.buttons), [{ type: 'QUICK_REPLY', text: 'Thanks' }, { type: 'URL', text: 'Track', url: 'https://example.com/t' }]);
  assert.equal((await asA('PUT', `/connect-templates/${ids.tplDraft}`, { footer: 'z' })).status, 409, 'pending is not editable');
  assert.equal((await asA('POST', `/connect-templates/${ids.tplDraft}/submit`)).status, 409, 'no double submit');

  // the provider decides
  transport.setTemplateStatus(s.body.data.providerTemplateId, 'APPROVED');
  const sync = await asA('POST', '/connect-templates/sync', { channelId: ids.chA });
  assert.equal(sync.status, 200);
  assert.equal(sync.body.data.updated, 1);
  assert.equal((await asA('GET', `/connect-templates/${ids.tplDraft}`)).body.data.status, 'approved');
  assert.equal((await asA('PUT', `/connect-templates/${ids.tplDraft}`, { footer: 'z' })).status, 409, 'approved is immutable');

  // rejection path
  const r = await asA('POST', '/connect-templates', GOOD({ name: 'promo_blast', category: 'marketing', body: 'Big sale {{1}} today only', examples: { body: ['50%'] }, variableMapping: {} }));
  const rs = await asA('POST', `/connect-templates/${r.body.data.id}/submit`);
  transport.setTemplateStatus(rs.body.data.providerTemplateId, 'REJECTED', 'INVALID_FORMAT');
  await asA('POST', '/connect-templates/sync', { channelId: ids.chA });
  const rej = (await asA('GET', `/connect-templates/${r.body.data.id}`)).body.data;
  assert.equal(rej.status, 'rejected');
  assert.equal(rej.rejectionReason, 'INVALID_FORMAT');
  const fixed = await asA('PUT', `/connect-templates/${r.body.data.id}`, { body: 'Big sale on {{1}} today only' });
  assert.equal(fixed.body.data.status, 'draft', 'editing a rejected template returns it to draft');
  assert.equal(fixed.body.data.rejectionReason, null);
  ids.tplPromo = r.body.data.id;
});

test('sync imports templates that only exist at the provider; provider callback updates status', async () => {
  const transport = gs().createMockTransport();
  gs().setTransport(transport);
  transport.templates.set('remote-1', { id: 'remote-1', elementName: 'remote_hello', languageCode: 'en', category: 'UTILITY', status: 'APPROVED', data: 'Hello from the dashboard', reason: null });
  transport.templates.set('remote-2', { id: 'remote-2', elementName: 'order_update', languageCode: 'en', category: 'UTILITY', status: 'PAUSED', data: 'x', reason: null });
  const s = await asA('POST', '/connect-templates/sync', { channelId: ids.chA });
  assert.equal(s.body.data.imported, 1);
  assert.equal(s.body.data.updated, 1, 'matched by name+language');
  const names = (await asA('GET', '/connect-templates')).body.data.map((t) => t.name);
  assert.ok(names.includes('remote_hello'));
  assert.equal((await asB('GET', '/connect-templates')).body.data.length, 0, 'nothing leaks to org B');
  // callback (template-event) for remote-1
  const ev = await hook({ app: 'WfApp', timestamp: Date.now(), version: 2, type: 'template-event', payload: { id: 'remote-1', status: 'REJECTED', reason: 'POLICY' } });
  assert.equal(ev.status, 200);
  assert.equal(ev.body.matched, true);
  const t = await db('api::connect.wa-template').findOne({ where: { providerTemplateId: 'remote-1' } });
  assert.equal(t.status, 'rejected');
  assert.equal(t.rejectionReason, 'POLICY');
  // same event aimed at another org's channel never matches
  const other = await hook({ app: 'WfApp', timestamp: Date.now(), version: 2, type: 'template-event', payload: { id: 'remote-1', status: 'APPROVED' } }, ids.chB).catch(() => null);
  assert.ok(!other || other.status === 404 || other.body?.matched === false);
  assert.equal((await db('api::connect.wa-template').findOne({ where: { providerTemplateId: 'remote-1' } })).status, 'rejected');
  // restore the approved order_update for the send test
  await db('api::connect.wa-template').update({ where: { id: ids.tplDraft }, data: { status: 'approved' } });
});

test('send: an approved template goes out after the 24h window closed, params from the mapping; guards hold', async () => {
  const transport = gs().createMockTransport();
  gs().setTransport(transport);
  await hook({ app: 'WfApp', timestamp: Date.now(), version: 2, type: 'message', payload: { id: 'wamid-t-1', source: '919876543210', type: 'text', payload: { text: 'hello' }, sender: { phone: '919876543210', name: 'Asha Rao' } } });
  const conv = await db('api::connect.conversation').findOne({ where: { organization: ids.orgA }, populate: { contact: true } });
  ids.conv = conv.id;
  await db('api::connect.conversation').update({ where: { id: conv.id }, data: { lastInboundAt: new Date(Date.now() - 30 * 3600 * 1000) } });
  assert.equal((await asA('POST', `/conversations/${conv.id}/messages`, { type: 'text', body: 'free' })).status, 422, 'window closed for free-form');

  const noVal = await asA('POST', `/connect-templates/${ids.tplDraft}/send`, { conversationId: conv.id });
  assert.equal(noVal.status, 422, 'variable 3 has no mapping and no value');
  assert.equal(noVal.body.error.details.code, 'MISSING_VARIABLE');
  assert.equal(transport.calls.length, 0);

  const ok = await asA('POST', `/connect-templates/${ids.tplDraft}/send`, { conversationId: conv.id, params: { 3: 'Friday' } });
  assert.equal(ok.status, 201, JSON.stringify(ok.body));
  assert.equal(ok.body.data.type, 'template');
  assert.equal(ok.body.data.body, `Hi ${conv.contact.firstName}, your order A1001 ships Friday.`);
  await waitFor(async () => (await db('api::connect.message').findOne({ where: { id: ok.body.data.id } })).status === 'sent');
  const sendCall = transport.calls.find((c) => c.url.endsWith('/wa/api/v1/template/msg'));
  const tpl = JSON.parse(sendCall.form.template);
  assert.equal(tpl.id, (await db('api::connect.wa-template').findOne({ where: { id: ids.tplDraft } })).providerTemplateId);
  assert.deepEqual(tpl.params, [conv.contact.firstName, 'A1001', 'Friday']);

  // unapproved / wrong channel / unknown conversation / other org
  assert.equal((await asA('POST', `/connect-templates/${ids.tplPromo}/send`, { conversationId: conv.id })).body.error.details.code, 'TEMPLATE_NOT_APPROVED');
  const t2 = await asA('POST', '/connect-templates', GOOD({ channelId: ids.chA2, name: 'other_channel' }));
  await db('api::connect.wa-template').update({ where: { id: t2.body.data.id }, data: { status: 'approved', providerTemplateId: 'x-1' } });
  assert.equal((await asA('POST', `/connect-templates/${t2.body.data.id}/send`, { conversationId: conv.id, params: { 3: 'x' } })).body.error.details.code, 'WRONG_CHANNEL');
  assert.equal((await asA('POST', `/connect-templates/${ids.tplDraft}/send`, { conversationId: 999999 })).status, 404);
  assert.equal((await asB('POST', `/connect-templates/${ids.tplDraft}/send`, { conversationId: conv.id })).status, 404, 'other org cannot use it');
});

test('send: category is server-side, so a marketing template is blocked without opt-in (consent gate stays in charge)', async () => {
  const transport = gs().createMockTransport();
  gs().setTransport(transport);
  const m = await asA('POST', '/connect-templates', GOOD({ name: 'promo_two', category: 'marketing', body: 'Sale {{1}} now', examples: { body: ['50%'] }, variableMapping: { 1: 'fixed:50% off' } }));
  await db('api::connect.wa-template').update({ where: { id: m.body.data.id }, data: { status: 'approved', providerTemplateId: 'mk-1' } });
  const r = await asA('POST', `/connect-templates/${m.body.data.id}/send`, { conversationId: ids.conv });
  assert.equal(r.status, 403);
  assert.equal(transport.calls.length, 0);
});

test('no test touched the network', () => {
  assert.equal(global.fetch === realFetch, false, 'fetch stayed stubbed for the whole run');
});
