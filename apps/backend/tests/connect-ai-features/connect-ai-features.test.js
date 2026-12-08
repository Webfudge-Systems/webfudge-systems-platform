'use strict';

/**
 * Connect C15: AI campaign writer, best send time, conversation summaries, sentiment alerts.
 * Real Strapi on a throwaway SQLite DB, AI_PROVIDER=mock. Never calls a real provider.
 *   npm run test:connect-ai-features   (from apps/backend)
 */
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');

const DB_REL = `.tmp/test-connect-ai-features-${process.pid}-${Date.now()}.db`;
const DB_PATH = path.join(__dirname, '..', '..', DB_REL);
const rand = () => crypto.randomBytes(16).toString('base64');
Object.assign(process.env, {
  NODE_ENV: 'test', PLATFORM_MODE: 'saas', DATABASE_CLIENT: 'sqlite', DATABASE_FILENAME: DB_REL,
  JWT_SECRET: rand(), ADMIN_JWT_SECRET: rand(), API_TOKEN_SALT: rand(), TRANSFER_TOKEN_SALT: rand(), ENCRYPTION_KEY: rand(),
  APP_KEYS: [rand(), rand()].join(','), CACHE_API_ENABLED: 'false', CONNECT_CREDENTIALS_KEY: crypto.randomBytes(32).toString('base64'),
  WEBCHAT_START_LIMIT_PER_MIN: '1000', WEBCHAT_IP_LIMIT_PER_MIN: '10000', WEBCHAT_MSG_LIMIT_PER_MIN: '1000',
  AI_ENABLED: 'true', AI_PROVIDER: 'mock', AI_EMBEDDINGS_PROVIDER: 'hash', CONNECT_AI_AUTORUN: 'on',
});
delete process.env.REDIS_URL;
delete process.env.VOYAGE_API_KEY;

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
  return { status: res.status, body: json };
}
const as = (k) => (m, u, b) => raw(m, u, { token: ids[`jwt${k}`], org: ids[`org${k}`], body: b });
const asA = as('A');
const asB = as('B');
const asC = as('C');
const create = (uid, data) => app.entityService.create(uid, { data });
const ORIGIN = 'https://shop.example.com';
const q = (uid) => app.db.query(uid);
const F = () => require('../../src/utils/connect-ai/features');
const C = () => require('../../src/utils/connect-ai/features-core');

function installProvider() {
  const { createMockProvider } = require('@webfudge/ai');
  const { mockRespond } = require('../../src/utils/ai/mock-responder');
  require('../../src/utils/ai').setProvider(createMockProvider({ respond: (req) => mockRespond(req) }));
}

before(async () => {
  const { createStrapi, compileStrapi } = require('@strapi/strapi');
  app = await createStrapi(await compileStrapi()).load();
  app.server.mount();
  await new Promise((r) => app.server.httpServer.listen(0, '127.0.0.1', r));
  base = `http://127.0.0.1:${app.server.httpServer.address().port}`;
  installProvider();
  const { addMember } = require('../../src/utils/saas-org');
  const appOf = async (slug, name) => {
    const [a] = await app.entityService.findMany('api::app.app', { filters: { slug }, limit: 1 });
    return a || create('api::app.app', { name, slug });
  };
  const connectApp = await appOf('connect', 'Connect');
  const crmApp = await appOf('crm', 'Grow');
  // A and B: Connect Business; C: Connect Pro (no connect.ai)
  for (const [key, plan] of [['A', 'professional'], ['B', 'professional'], ['C', 'standard']]) {
    const org = await create('api::organization.organization', { name: `Org ${key}`, slug: `cai-${key.toLowerCase()}-${Date.now()}` });
    ids[`org${key}`] = org.id;
    await create('api::subscription.subscription', { organization: org.id, app: connectApp.id, status: 'active', planCode: plan, startDate: new Date(), currentPeriodEnd: new Date(Date.now() + 30 * 864e5), totalUsers: 5 });
    await create('api::subscription.subscription', { organization: org.id, app: crmApp.id, status: 'active', planCode: 'free', startDate: new Date() });
    const u = await app.plugin('users-permissions').service('user').add({ username: `ai${key}${Date.now()}`, email: `ai-${key.toLowerCase()}@cai.test`, firstName: `Agent${key}`, password: 'Passw0rd!x', confirmed: true, provider: 'local' });
    await addMember(app, { orgId: org.id, userId: u.id, role: 'Admin' });
    ids[`user${key}`] = u.id;
    ids[`jwt${key}`] = app.plugin('users-permissions').service('jwt').issue({ id: u.id });
  }
  const w = await asA('POST', '/connect-webchat/widgets', { name: 'Site A', config: {} });
  ids.keyA = w.body.data.widgetKey;
});

after(async () => {
  console.log = realLog;
  if (app) await app.destroy();
  for (const s of ['', '-journal', '-wal', '-shm']) fs.rmSync(DB_PATH + s, { force: true });
});

async function chat(text, { key = ids.keyA } = {}) {
  const s = await raw('POST', '/connect-webchat/public/session', { text: true, headers: { Origin: ORIGIN }, body: { key, name: 'Asha Rao', phone: `+91 9${Math.floor(100000000 + Math.random() * 899999999)}`, consent: true } });
  assert.equal(s.status, 201, JSON.stringify(s.body));
  const token = s.body.data.token;
  const convId = Number(token.split('.')[0]);
  const send = async (body) => {
    const r = await raw('POST', '/connect-webchat/public/messages', { text: true, headers: { Origin: ORIGIN }, body: { token, body } });
    assert.equal(r.status, 201, JSON.stringify(r.body));
    await F().idle();
    return r;
  };
  if (text) await send(text);
  return { token, convId, send };
}
const conv = (id) => q('api::connect.conversation').findOne({ where: { id } });
const notes = (userId) => q('api::notification.notification').findMany({ where: { user: userId, type: 'warning' } });
const featureCredits = async (orgId, feature) => ((await require('../../src/utils/ai').creditStatus(app, orgId)).byFeature.find((f) => f.feature === feature) || { calls: 0 }).calls;

// ---- pure logic ----------------------------------------------------------------------------------
test('sentiment heuristic: English, Hindi, Hinglish, negation, neutral', () => {
  const h = (t) => C().heuristicSentiment(t);
  assert.equal(h('This is the worst service, I want a refund immediately!!').label, 'negative');
  assert.equal(h('This is the worst service, I want a refund immediately!!').urgent, true);
  assert.equal(h('bahut bakwas service, turant refund do').label, 'negative');
  assert.equal(h('बहुत बकवास सर्विस, तुरंत पैसे वापस करो').label, 'negative');
  assert.equal(h('Thanks, great help').label, 'positive');
  assert.equal(h('not good at all').label, 'negative');
  assert.equal(h('What are your opening hours?').label, 'neutral');
  assert.equal(h('').label, 'neutral');
  assert.equal(C().shouldAlert(h('Can you call me urgently?')), true);
  assert.equal(C().shouldAlert(h('Thanks')), false);
});

test('template compliance: variables, length, opt-out', () => {
  const ok = C().checkTemplate('Hi {{1}}, your order {{2}} has shipped. Reply STOP to opt out.', { category: 'marketing' });
  assert.equal(ok.ok, true, JSON.stringify(ok));
  assert.deepEqual(ok.variables, [1, 2]);
  const e = C().checkTemplate('{{1}} {{3}}{{4}} hello', {}).errors.join(' | ');
  assert.match(e, /start with a variable/);
  assert.match(e, /next to each other/);
  assert.match(e, /no gaps/);
  assert.equal(C().checkTemplate('x'.repeat(1100)).ok, false);
  assert.equal(C().checkTemplate('Hi {{1}}, your code is ready for pickup today.', { category: 'marketing' }).warnings.some((w) => /opt out/.test(w)), true);
  assert.equal(C().checkTemplate('Hi {{1}}, your code is ready for pickup today.', { category: 'utility' }).warnings.some((w) => /opt out/.test(w)), false);
  assert.equal(C().withOptOut('Hello there', { category: 'marketing', language: 'hi' }).added, true);
  assert.equal(C().withOptOut('Hello there, reply STOP to quit', { category: 'marketing', language: 'en' }).added, false);
});

test('send time: recency weighting, fallbacks, next occurrence in the future', () => {
  const now = new Date('2026-12-08T06:00:00Z');
  const at = (daysAgo, utcHour) => new Date(Date.UTC(2026, 11, 8 - daysAgo, utcHour, 0));
  const scoped = [1, 2, 3, 4, 5].map((d) => ({ at: at(d, 9) })); // 14:30 IST
  const r = C().recommendSendTime({ scoped, now });
  assert.equal(r.basis, 'scoped');
  assert.equal(r.bestHour, 14);
  assert.ok(new Date(r.nextAt) > now);
  assert.equal(r.confidence, 'low');
  // few contact events -> org wide
  const orgWide = Array.from({ length: 12 }, (_, i) => ({ at: at(i + 1, 4) })); // 09:30 IST
  assert.equal(C().recommendSendTime({ scoped: scoped.slice(0, 1), orgWide, now }).basis, 'org');
  assert.equal(C().recommendSendTime({ scoped: scoped.slice(0, 1), orgWide, now }).bestHour, 9);
  // nothing -> default
  const d = C().recommendSendTime({ now });
  assert.equal(d.basis, 'default');
  assert.equal(d.bestHour, 11);
  assert.equal(d.confidence, 'none');
});

// ---- sentiment on inbound + alerts -----------------------------------------------------------------
test('inbound negative message flags the conversation, alerts managers once, never replies', async () => {
  const before = (await notes(ids.userA)).length;
  const c = await chat('Where is my order?');
  assert.equal((await conv(c.convId)).metadata?.sentiment?.label, 'neutral');
  assert.equal((await notes(ids.userA)).length, before);
  await c.send('This is the worst service, I want a refund immediately!!');
  const s = (await conv(c.convId)).metadata.sentiment;
  assert.equal(s.label, 'negative');
  assert.equal(s.urgent, true);
  assert.equal(s.source, 'heuristic');
  const n = await notes(ids.userA);
  assert.equal(n.length, before + 1);
  assert.equal(n[n.length - 1].data.conversationId, c.convId);
  await c.send('bakwas, still waiting');
  assert.equal((await notes(ids.userA)).length, before + 1, 'second flagged message inside 6h does not alert again');
  const out = await q('api::connect.message').count({ where: { conversation: c.convId, direction: 'outbound' } });
  assert.equal(out, 0, 'features never send replies');
  ids.negConv = c.convId;

  const get = await asA('GET', `/connect-ai/conversations/${c.convId}/sentiment`);
  assert.equal(get.status, 200);
  assert.equal(get.body.data.label, 'negative');
  const alerts = await asA('GET', '/connect-ai/alerts');
  assert.equal(alerts.status, 200);
  assert.ok(alerts.body.data.some((a) => a.conversation.id === c.convId && a.conversation.sentiment?.label === 'negative'));
  assert.equal((await asB('GET', '/connect-ai/alerts')).body.data.some((a) => a.conversation.id === c.convId), false, 'other org sees nothing');
  assert.equal((await asB('GET', `/connect-ai/conversations/${c.convId}/sentiment`)).status, 404);
});

test('sentiment on demand uses the model, is metered, and needs the Business plan', async () => {
  const calls = await featureCredits(ids.orgA, 'connect.sentiment');
  const r = await asA('POST', `/connect-ai/conversations/${ids.negConv}/sentiment`);
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.equal(r.body.data.source, 'ai');
  assert.equal(r.body.data.label, 'negative');
  assert.equal(await featureCredits(ids.orgA, 'connect.sentiment'), calls + 1);
  const c = await asC('POST', `/connect-ai/conversations/${ids.negConv}/sentiment`);
  assert.ok([402, 403, 404].includes(c.status), String(c.status));
});

// ---- summaries ---------------------------------------------------------------------------------------
test('summary: on demand stored on the conversation, readable, tenant isolated, auto on resolve', async () => {
  const c = await chat('Hi, I need a quote for 20 units');
  await c.send('Also can you deliver to Pune by Friday?');
  assert.equal((await asA('GET', `/connect-ai/conversations/${c.convId}/summary`)).body.data, null);
  const r = await asA('POST', `/connect-ai/conversations/${c.convId}/summary`);
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.equal(r.body.data.source, 'ai');
  assert.equal(r.body.data.trigger, 'manual');
  assert.match(r.body.data.summary, /Pune/);
  assert.ok(r.body.data.keyPoints.length >= 1);
  assert.equal((await conv(c.convId)).metadata.summary.messageCount, 2);
  assert.equal((await asA('GET', `/connect-ai/conversations/${c.convId}/summary`)).body.data.summary, r.body.data.summary);
  assert.equal((await asB('GET', `/connect-ai/conversations/${c.convId}/summary`)).status, 404);
  assert.equal((await asB('POST', `/connect-ai/conversations/${c.convId}/summary`)).status, 404);

  const calls = await featureCredits(ids.orgA, 'connect.summary');
  const res = await asA('PUT', `/conversations/${c.convId}/status`, { status: 'resolved' });
  assert.equal(res.status, 200, JSON.stringify(res.body));
  await F().idle();
  const stored = (await conv(c.convId)).metadata.summary;
  assert.equal(stored.trigger, 'resolved');
  assert.equal(await featureCredits(ids.orgA, 'connect.summary'), calls + 1);
});

test('summary on an empty conversation is a 400 and a plain-text fallback exists', async () => {
  const empty = await create('api::connect.conversation', { organization: ids.orgA, status: 'open', tags: [] });
  const r = await asA('POST', `/connect-ai/conversations/${empty.id}/summary`);
  assert.equal(r.status, 400);
  const h = F().heuristicSummary([{ direction: 'inbound', body: 'Need help' }, { direction: 'outbound', body: 'Sure' }]);
  assert.match(h.summary, /Need help/);
});

// ---- campaign writer --------------------------------------------------------------------------------
test('writer: variants per language with compliance, opt-out added, metered, drafts only', async () => {
  const before = await q('api::connect.message').count({ where: { organization: ids.orgA } });
  const calls = await featureCredits(ids.orgA, 'connect.writer');
  const r = await asA('POST', '/connect-ai/writer/generate', { goal: 'announce our Diwali sale with free delivery', audience: 'repeat customers', tone: 'warm', languages: ['en', 'hi', 'hinglish'], count: 2, category: 'marketing' });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  const v = r.body.data.variants;
  assert.equal(v.length, 6);
  assert.deepEqual([...new Set(v.map((x) => x.language))].sort(), ['en', 'hi', 'hinglish']);
  for (const x of v) {
    assert.equal(x.compliance.ok, true, JSON.stringify(x));
    assert.ok(x.optOutAdded, 'marketing copy gets an opt-out line');
    assert.match(x.body, /STOP/);
    assert.ok(x.characters <= 1024);
  }
  assert.match(v.find((x) => x.language === 'hi').body, /[\u0900-\u097F]/);
  assert.equal(await featureCredits(ids.orgA, 'connect.writer'), calls + 1);
  assert.equal(await q('api::connect.message').count({ where: { organization: ids.orgA } }), before, 'the writer sends nothing');
  const u = await asA('POST', '/connect-ai/writer/generate', { goal: 'your order has shipped', languages: ['en'], category: 'utility', count: 1 });
  assert.equal(u.body.data.variants[0].optOutAdded, false);
});

test('writer: validation, plan gate and tenant credits', async () => {
  assert.equal((await asA('POST', '/connect-ai/writer/generate', { audience: 'x' })).status, 400);
  assert.equal((await asA('POST', '/connect-ai/writer/generate', { goal: 'x', languages: ['klingon'] })).status, 400);
  const c = await asC('POST', '/connect-ai/writer/generate', { goal: 'hello' });
  assert.ok([402, 403].includes(c.status), String(c.status));
  const noAuth = await raw('POST', '/connect-ai/writer/generate', { body: { goal: 'x' } });
  assert.ok([401, 403].includes(noAuth.status));
});

test('writer: AI credits exhausted answers 402 and heuristics still work', async () => {
  const org = ids.orgB;
  await app.entityService.create('api::ai.ai-usage', { data: { organization: org, orgKey: org, period: require('../../src/utils/ai').currentPeriod().period, feature: 'connect.agent', app: 'connect', task: 'draft', tier: 'strong', provider: 'mock', model: 'mock', credits: 1000000, status: 'ok' } });
  const r = await asB('POST', '/connect-ai/writer/generate', { goal: 'hello there', languages: ['en'] });
  assert.equal(r.status, 402, JSON.stringify(r.body));
  assert.equal(r.body.error.details.code, 'AI_CREDITS_EXHAUSTED');
  assert.equal((await asB('POST', '/connect-ai/send-time', {})).status, 200, 'send time costs no credits');
});

// ---- send time -----------------------------------------------------------------------------------
test('send time: computed from reply history per contact, segment and org, default when empty', async () => {
  const contact = await create('api::contact.contact', { firstName: 'Ravi', lastName: 'K', phone: '+919800000001', organization: ids.orgA }).catch(() => null);
  const ch = (await q('api::connect.channel').findMany({ where: { organization: ids.orgA }, limit: 1 }))[0];
  const cv = await create('api::connect.conversation', { organization: ids.orgA, channel: ch.id, ...(contact ? { contact: contact.id } : {}), status: 'open', tags: [] });
  for (let d = 1; d <= 8; d += 1) {
    const at = new Date(); at.setUTCDate(at.getUTCDate() - d); at.setUTCHours(15, 0, 0, 0); // 20:30 IST
    await create('api::connect.message', { organization: ids.orgA, conversation: cv.id, channel: ch.id, direction: 'inbound', type: 'text', body: `reply ${d}`, status: 'delivered', sentAt: at });
  }
  if (contact) {
    const one = await asA('POST', '/connect-ai/send-time', { contactId: contact.id });
    assert.equal(one.status, 200, JSON.stringify(one.body));
    assert.equal(one.body.data.basis, 'contact');
    assert.equal(one.body.data.bestHour, 20);
    assert.ok(one.body.data.samples >= 8);
    const seg = await asA('POST', '/connect-ai/send-time', { contactIds: [contact.id, 999999] });
    assert.equal(seg.body.data.basis, 'segment');
    assert.ok(new Date(seg.body.data.nextAt) > new Date());
  }
  const org = await asA('POST', '/connect-ai/send-time', {});
  assert.equal(org.body.data.basis, 'org');
  assert.equal(org.body.data.method, 'rules');
  const utc = await asA('POST', '/connect-ai/send-time', { timeZone: 'UTC' });
  assert.equal(utc.body.data.bestHour, 15);
  assert.equal((await asA('POST', '/connect-ai/send-time', { timeZone: 'Mars/Base' })).status, 400);
  const other = await asB('POST', '/connect-ai/send-time', {});
  assert.equal(other.body.data.basis, 'default', 'another org has none of A\'s history');
  assert.equal(other.body.data.nextAt != null, true);
});
