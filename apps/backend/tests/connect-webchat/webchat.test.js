'use strict';

/**
 * Connect C11: website chat widget. Real Strapi on a throwaway SQLite DB.
 *   npm run test:connect-webchat   (from apps/backend)
 */
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');

const DB_REL = `.tmp/test-webchat-${process.pid}-${Date.now()}.db`;
const DB_PATH = path.join(__dirname, '..', '..', DB_REL);
const rand = () => crypto.randomBytes(16).toString('base64');
Object.assign(process.env, {
  NODE_ENV: 'test', PLATFORM_MODE: 'saas', DATABASE_CLIENT: 'sqlite', DATABASE_FILENAME: DB_REL,
  JWT_SECRET: rand(), ADMIN_JWT_SECRET: rand(), API_TOKEN_SALT: rand(), TRANSFER_TOKEN_SALT: rand(), ENCRYPTION_KEY: rand(),
  APP_KEYS: [rand(), rand()].join(','), CACHE_API_ENABLED: 'false', CONNECT_CREDENTIALS_KEY: crypto.randomBytes(32).toString('base64'),
  WEBCHAT_START_LIMIT_PER_MIN: '1000', WEBCHAT_IP_LIMIT_PER_MIN: '10000', WEBCHAT_MSG_LIMIT_PER_MIN: '1000',
});
delete process.env.REDIS_URL;

let app;
let base;
const ids = {};
const realLog = console.log;
if (!process.env.TEST_VERBOSE) console.log = () => {};

async function raw(method, url, { token, body, org, headers = {}, text } = {}) {
  const res = await fetch(`${base}/api${url}`, {
    method,
    headers: { ...(text ? { 'Content-Type': 'text/plain;charset=UTF-8' } : { 'Content-Type': 'application/json' }), ...(token ? { Authorization: `Bearer ${token}` } : {}), ...(org ? { 'X-Organization-Id': String(org) } : {}), ...headers },
    body: body ? JSON.stringify(body) : undefined,
  });
  let json = null;
  try { json = await res.json(); } catch { /* empty */ }
  return { status: res.status, body: json, headers: res.headers };
}
const asA = (m, u, b) => raw(m, u, { token: ids.jwtA, org: ids.orgA, body: b });
const asB = (m, u, b) => raw(m, u, { token: ids.jwtB, org: ids.orgB, body: b });
const create = (uid, data) => app.entityService.create(uid, { data });
const ORIGIN = 'https://shop.example.com';
const pubStart = (key, extra = {}, headers = { Origin: ORIGIN }) =>
  raw('POST', '/connect-webchat/public/session', { text: true, headers, body: { key, name: 'Asha Rao', phone: '+91 98765 43210', consent: true, pageUrl: `${ORIGIN}/pricing`, utm: { utm_source: 'google', utm_medium: 'cpc', utm_campaign: 'spring' }, ...extra } });
const rl = () => require('../../src/utils/lead-capture/rate-limit');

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
  const connectApp = await appOf('connect', 'Connect');
  const crmApp = await appOf('crm', 'Grow');
  const user = async (name, role) =>
    app.plugin('users-permissions').service('user').add({ username: `${name}${Date.now()}`, email: `${name.toLowerCase()}@wc.test`, firstName: name, password: 'Passw0rd!x', confirmed: true, provider: 'local' });
  for (const key of ['A', 'B']) {
    const org = await create('api::organization.organization', { name: `Org ${key}`, slug: `wc-${key.toLowerCase()}-${Date.now()}` });
    ids[`org${key}`] = org.id;
    for (const a of [connectApp, crmApp]) await create('api::subscription.subscription', { organization: org.id, app: a.id, status: 'active', planCode: 'free', startDate: new Date() });
    const u = await user(`Agent${key}`);
    await addMember(app, { orgId: org.id, userId: u.id, role: 'Admin' });
    ids[`jwt${key}`] = app.plugin('users-permissions').service('jwt').issue({ id: u.id });
  }
  const a = await asA('POST', '/connect-webchat/widgets', { name: 'Site A', config: { allowedDomains: ['example.com'], brandColor: '#112233', whatsappNumber: '+91 98765 00000' } });
  ids.keyA = a.body.data.widgetKey;
  ids.widgetA = a.body.data.id;
  const b = await asB('POST', '/connect-webchat/widgets', { name: 'Site B' });
  ids.keyB = b.body.data.widgetKey;
});

after(async () => {
  console.log = realLog;
  if (app) await app.destroy();
  for (const s of ['', '-journal', '-wal', '-shm']) fs.rmSync(DB_PATH + s, { force: true });
});

test('settings: admin only, tenant scoped, config sanitised, key rotates', async () => {
  assert.equal((await raw('GET', '/connect-webchat/widgets')).status, 401);
  const list = await asA('GET', '/connect-webchat/widgets');
  assert.equal(list.body.data.length, 1);
  assert.match(list.body.data[0].widgetKey, /^wk_[0-9a-f]{32}$/);
  assert.equal((await asB('GET', '/connect-webchat/widgets')).body.data[0].widgetKey, ids.keyB);
  assert.equal((await asB('PUT', `/connect-webchat/widgets/${ids.widgetA}`, { config: { title: 'hacked' } })).status, 404, 'cross-org update');
  assert.equal((await asB('POST', `/connect-webchat/widgets/${ids.widgetA}/rotate-key`)).status, 404, 'cross-org rotate');
  const bad = await asA('PUT', `/connect-webchat/widgets/${ids.widgetA}`, { config: { brandColor: 'red;}</style><script>', logoUrl: 'javascript:alert(1)', title: '<b>Hi</b>', allowedDomains: ['https://Example.com/path'] } });
  assert.equal(bad.status, 200);
  const c = bad.body.data.config;
  assert.equal(c.brandColor, '#f97316');
  assert.equal(c.logoUrl, '');
  assert.ok(!/[<>]/.test(c.title));
  assert.deepEqual(c.allowedDomains, ['example.com']);
  await asA('PUT', `/connect-webchat/widgets/${ids.widgetA}`, { config: { brandColor: '#112233' } });
  const rot = await asA('POST', `/connect-webchat/widgets/${ids.widgetA}/rotate-key`);
  assert.notEqual(rot.body.data.widgetKey, ids.keyA);
  assert.equal((await raw('GET', `/connect-webchat/public/config?key=${ids.keyA}`, { headers: { Origin: ORIGIN } })).status, 404, 'old key dead');
  ids.keyA = rot.body.data.widgetKey;
});

test('public config: no org data, CORS only for allowed origins', async () => {
  const ok = await raw('GET', `/connect-webchat/public/config?key=${ids.keyA}`, { headers: { Origin: ORIGIN } });
  assert.equal(ok.status, 200);
  assert.equal(ok.headers.get('access-control-allow-origin'), ORIGIN);
  assert.equal(ok.headers.get('cache-control'), 'no-store');
  const d = ok.body.data;
  assert.equal(d.brandColor, '#112233');
  assert.equal(d.whatsapp.number, '919876500000');
  const dump = JSON.stringify(ok.body);
  for (const leak of ['organization', 'Org A', 'credentials', String(ids.orgA)]) assert.ok(!dump.includes(`"${leak}"`) && !dump.includes('Org A'), `leaks ${leak}`);
  const evil = await raw('GET', `/connect-webchat/public/config?key=${ids.keyA}`, { headers: { Origin: 'https://evil.test' } });
  assert.equal(evil.status, 403);
  assert.equal(evil.body.error.code, 'ORIGIN_NOT_ALLOWED');
  assert.equal((await raw('GET', '/connect-webchat/public/config?key=wk_nope')).status, 404);
  assert.equal((await raw('GET', `/connect-webchat/public/config?key=${ids.keyB}`, { headers: { Origin: 'https://anything.test' } })).status, 200, 'empty allow-list = any site');
  const sub = await raw('GET', `/connect-webchat/public/config?key=${ids.keyA}`, { headers: { Origin: 'https://www.example.com' } });
  assert.equal(sub.status, 200, 'subdomain of allowed domain');
});

test('session validation: name, phone, consent, origin', async () => {
  assert.equal((await pubStart(ids.keyA, { consent: false })).body.error.code, 'CONSENT_REQUIRED');
  assert.equal((await pubStart(ids.keyA, { name: '' })).body.error.code, 'NAME_REQUIRED');
  assert.equal((await pubStart(ids.keyA, { phone: '12' })).body.error.code, 'BAD_PHONE');
  assert.equal((await pubStart(ids.keyA, { phone: '', email: '' })).body.error.code, 'PHONE_REQUIRED');
  assert.equal((await pubStart(ids.keyA, {}, { Origin: 'https://evil.test' })).status, 403);
  const none = await pubStart(ids.keyA, {}, {});
  assert.equal(none.status, 403, 'no Origin/Referer when an allow-list is set');
});

test('session start creates the Grow lead with UTM source + opens a conversation with consent', async () => {
  const r = await pubStart(ids.keyA, { email: 'asha@example.com' });
  assert.equal(r.status, 201);
  assert.match(r.body.data.token, /^\d+\.[\w-]{16,}$/);
  const leads = await app.db.query('api::lead-company.lead-company').findMany({ where: { organization: ids.orgA } });
  assert.equal(leads.length, 1);
  assert.equal(leads[0].source, 'WEBSITE_CHAT');
  assert.equal(leads[0].sourceDetails.utm_source, 'google');
  assert.equal(leads[0].sourceDetails.utm_campaign, 'spring');
  assert.equal(leads[0].sourceDetails.pageUrl, `${ORIGIN}/pricing`);
  const convId = Number(r.body.data.token.split('.')[0]);
  const conv = await app.db.query('api::connect.conversation').findOne({ where: { id: convId }, populate: { channel: true } });
  assert.equal(conv.channel.type, 'webchat');
  assert.equal(conv.metadata.webchat.consent.given, true);
  assert.ok(conv.metadata.webchat.consent.at);
  assert.ok(!JSON.stringify(conv.metadata).includes(r.body.data.token.split('.')[1]), 'secret itself never stored');
  ids.tokenA = r.body.data.token;
  ids.convA = convId;
});

test('dedupe: same phone reuses the Grow lead + contact; earlier token is ended', async () => {
  const before = await app.db.query('api::lead-company.lead-company').count({ where: { organization: ids.orgA } });
  const r = await pubStart(ids.keyA, { name: 'Asha R', utm: { utm_source: 'newsletter' } });
  assert.equal(r.status, 201);
  assert.equal(await app.db.query('api::lead-company.lead-company').count({ where: { organization: ids.orgA } }), before, 'no second lead');
  const contacts = await app.db.query('api::contact.contact').findMany({ where: { organization: ids.orgA } });
  assert.equal(contacts.length, 1, 'one contact for the same person');
  const old = await app.db.query('api::connect.conversation').findOne({ where: { id: ids.convA } });
  assert.equal(old.status, 'resolved');
  assert.equal((await raw('GET', `/connect-webchat/public/messages?token=${ids.tokenA}`, { headers: { Origin: ORIGIN } })).status, 200, 'old token still reads its own thread');
  ids.tokenA = r.body.data.token;
  ids.convA = Number(r.body.data.token.split('.')[0]);
});

test('existing Grow lead + contact is matched, not duplicated (G4)', async () => {
  const { ingestLead } = require('../../src/utils/lead-ingest');
  const seeded = await ingestLead(app, { orgId: ids.orgA, source: 'MANUAL', lead: { fullName: 'Ravi K', phone: '+919811122233', companyName: 'Ravi Traders' } });
  const leadsBefore = await app.db.query('api::lead-company.lead-company').count({ where: { organization: ids.orgA } });
  const r = await pubStart(ids.keyA, { name: 'Ravi K', phone: '98111 22233' });
  assert.equal(r.status, 201);
  assert.equal(await app.db.query('api::lead-company.lead-company').count({ where: { organization: ids.orgA } }), leadsBefore, 'merged into the existing lead');
  const conv = await app.db.query('api::connect.conversation').findOne({ where: { id: Number(r.body.data.token.split('.')[0]) }, populate: { contact: true } });
  assert.equal(conv.contact.id, seeded.contactId);
  const all = await app.db.query('api::contact.contact').findMany({ where: { organization: ids.orgA, phone: { $contains: '9811122233' } } });
  assert.equal(all.length, 1);
});

test('chat both ways: visitor message lands in inbox, agent reply arrives by poll + stream and is marked delivered', async () => {
  const send = (body, extra = {}) => raw('POST', '/connect-webchat/public/messages', { text: true, headers: { Origin: ORIGIN }, body: { token: ids.tokenA, body, ...extra } });
  const m1 = await send('Hello <img src=x onerror=alert(1)>', { clientId: 'c1' });
  assert.equal(m1.status, 201);
  assert.equal((await send('Hello <img src=x onerror=alert(1)>', { clientId: 'c1' })).body.data.id, m1.body.data.id, 'idempotent by clientId');
  const conv = (await asA('GET', `/conversations/${ids.convA}`)).body.data;
  assert.equal(conv.unreadCount, 1);
  const msgs = (await asA('GET', `/conversations/${ids.convA}/messages`)).body.data;
  assert.equal(msgs.length, 1);
  assert.equal(msgs[0].body, 'Hello <img src=x onerror=alert(1)>', 'stored as plain text (escaped when rendered)');
  // agent reply via the normal C2 endpoint
  const reply = await asA('POST', `/conversations/${ids.convA}/messages`, { body: 'Hi Asha, how can I help?' });
  assert.equal(reply.status, 201);
  assert.equal(reply.body.data.status, 'queued');
  const poll = await raw('GET', `/connect-webchat/public/messages?token=${ids.tokenA}&after=${m1.body.data.id}`, { headers: { Origin: ORIGIN } });
  assert.equal(poll.body.data.length, 1);
  assert.equal(poll.body.data[0].body, 'Hi Asha, how can I help?');
  assert.equal((await app.db.query('api::connect.message').findOne({ where: { id: reply.body.data.id } })).status, 'delivered');
  // live stream
  const ctl = new AbortController();
  const res = await fetch(`${base}/api/connect-webchat/public/stream?token=${ids.tokenA}&after=${reply.body.data.id}`, { headers: { Origin: ORIGIN }, signal: ctl.signal });
  assert.equal(res.headers.get('content-type'), 'text/event-stream; charset=utf-8');
  const reader = res.body.getReader();
  const got = new Promise(async (resolve) => {
    let buf = '';
    for (;;) {
      const { value, done } = await reader.read();
      if (done) return resolve(buf);
      buf += Buffer.from(value).toString();
      if (buf.includes('event: message')) return resolve(buf);
    }
  });
  await new Promise((r) => setTimeout(r, 150));
  const live = await asA('POST', `/conversations/${ids.convA}/messages`, { body: 'live reply' });
  const text = await got;
  ctl.abort();
  assert.match(text, /live reply/);
  await new Promise((r) => setTimeout(r, 100));
  assert.equal((await app.db.query('api::connect.message').findOne({ where: { id: live.body.data.id } })).status, 'delivered');
});

test('visitor token: scoped to one conversation, tamper/foreign/invalid rejected', async () => {
  const [id, secret] = ids.tokenA.split('.');
  const get = (t) => raw('GET', `/connect-webchat/public/messages?token=${t}`, { headers: { Origin: ORIGIN } });
  assert.equal((await get(`${id}.${secret.slice(0, -1)}x`)).status, 401, 'wrong secret');
  assert.equal((await get(`${Number(id) + 1}.${secret}`)).status, 401, 'secret on another conversation');
  assert.equal((await get('garbage')).status, 401);
  const b = await raw('POST', '/connect-webchat/public/session', { text: true, body: { key: ids.keyB, name: 'Bea', phone: '+919900011122', consent: true } });
  assert.equal(b.status, 201);
  const tokB = b.body.data.token;
  assert.equal((await get(tokB)).status, 200);
  const [bid, bsec] = tokB.split('.');
  assert.equal((await get(`${id}.${bsec}`)).status, 401, 'org B secret cannot open org A conversation');
  assert.equal((await get(`${bid}.${secret}`)).status, 401);
  // org A cannot see org B's conversation through the agent API
  assert.equal((await asA('GET', `/conversations/${bid}`)).status, 404);
  // a disabled widget kills its tokens
  await asB('PUT', `/connect-webchat/widgets/${(await asB('GET', '/connect-webchat/widgets')).body.data[0].id}`, { status: 'disabled' });
  assert.equal((await get(tokB)).status, 404);
});

test('cross-org: leads/contacts of org B never appear in org A', async () => {
  const leadsA = await app.db.query('api::lead-company.lead-company').findMany({ where: { organization: ids.orgA } });
  const leadsB = await app.db.query('api::lead-company.lead-company').findMany({ where: { organization: ids.orgB } });
  assert.ok(leadsB.length >= 1);
  assert.ok(!leadsA.some((l) => leadsB.some((x) => x.id === l.id)));
  assert.ok(!leadsA.some((l) => String(l.phone).includes('9900011122')));
});

test('XSS: visitor name / utm / page url are stripped of markup before storage', async () => {
  const r = await pubStart(ids.keyA, { name: '<script>alert(1)</script>Eve', phone: '+919700011122', pageUrl: 'javascript:alert(1)', utm: { utm_source: '<img src=x onerror=alert(1)>' } });
  assert.equal(r.status, 201);
  const lead = (await app.db.query('api::lead-company.lead-company').findMany({ where: { organization: ids.orgA } })).find((l) => String(l.phone).includes('9700011122'));
  assert.ok(lead);
  const dump = JSON.stringify(lead);
  assert.ok(!/[<>]/.test(lead.companyName) && !/[<>]/.test(JSON.stringify(lead.sourceDetails)), dump);
  assert.equal(lead.sourceDetails.pageUrl, '');
  const ct = await raw('GET', `/connect-webchat/public/messages?token=${r.body.data.token}`, { headers: { Origin: ORIGIN } });
  assert.equal(ct.headers.get('x-content-type-options'), 'nosniff');
  assert.match(ct.headers.get('content-type'), /application\/json/);
  const fs2 = require('node:fs');
  const widget = fs2.readFileSync(path.join(__dirname, '../../../connect/public/widget.js'), 'utf8');
  assert.ok(!/innerHTML\s*=\s*[^'"`;]*(name|body|text|msg|greeting|title)/i.test(widget), 'widget never assigns visitor/config data to innerHTML');
});

test('limits: honeypot, long input, per-IP and per-key rate limits', async () => {
  const before = await app.db.query('api::lead-company.lead-company').count({ where: { organization: ids.orgA } });
  const hp = await pubStart(ids.keyA, { website: 'http://spam', phone: '+919600011122' });
  assert.equal(hp.status, 201, 'bots see success');
  assert.equal(await app.db.query('api::lead-company.lead-company').count({ where: { organization: ids.orgA } }), before, 'nothing stored');
  const tok = (await pubStart(ids.keyA, { phone: '+919500011122' })).body.data.token;
  const send = (body) => raw('POST', '/connect-webchat/public/messages', { text: true, headers: { Origin: ORIGIN }, body: { token: tok, body } });
  assert.equal((await send('x'.repeat(5000))).status, 413);
  assert.equal((await send('   ')).status, 422);
  const stored = (await send('y'.repeat(2000))).body.data.body;
  assert.equal(stored.length, 2000);
  // rate limits
  rl().resetRateLimits();
  process.env.WEBCHAT_START_LIMIT_PER_MIN = '2';
  const codes = [];
  for (let i = 0; i < 4; i++) codes.push((await pubStart(ids.keyA, { phone: `+9194000111${i}${i}` })).status);
  assert.deepEqual(codes, [201, 201, 429, 429]);
  process.env.WEBCHAT_START_LIMIT_PER_MIN = '1000';
  rl().resetRateLimits();
  process.env.WEBCHAT_KEY_LIMIT_PER_MIN = '3';
  const k = [];
  for (let i = 0; i < 5; i++) k.push((await raw('GET', `/connect-webchat/public/config?key=${ids.keyA}`, { headers: { Origin: ORIGIN } })).status);
  assert.deepEqual(k, [200, 200, 200, 429, 429]);
  process.env.WEBCHAT_KEY_LIMIT_PER_MIN = '600';
  rl().resetRateLimits();
  process.env.WEBCHAT_IP_LIMIT_PER_MIN = '2';
  const ip = [];
  for (let i = 0; i < 4; i++) ip.push((await raw('GET', `/connect-webchat/public/config?key=${ids.keyA}`, { headers: { Origin: ORIGIN } })).status);
  assert.deepEqual(ip, [200, 200, 429, 429]);
  process.env.WEBCHAT_IP_LIMIT_PER_MIN = '10000';
  rl().resetRateLimits();
});

test('business hours: offline flag + WhatsApp fallback', () => {
  const W = require('../../src/utils/connect-webchat');
  const hours = { enabled: true, timezone: 'Asia/Kolkata', days: [1, 2, 3, 4, 5], start: '09:00', end: '18:00' };
  assert.equal(W.isOnline(hours, new Date('2026-12-02T06:00:00Z')), true); // Wed 11:30 IST
  assert.equal(W.isOnline(hours, new Date('2026-12-02T14:00:00Z')), false); // Wed 19:30 IST
  assert.equal(W.isOnline(hours, new Date('2026-12-06T06:00:00Z')), false); // Sun
  assert.equal(W.isOnline({ enabled: false }), true);
});
