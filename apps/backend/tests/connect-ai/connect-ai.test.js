'use strict';

/**
 * Connect C14: AI agent (knowledge base, answers with sources, handoff, guardrails, credits, plan gate).
 * Real Strapi on a throwaway SQLite DB, AI_PROVIDER=mock. Never calls a real provider.
 *   npm run test:connect-ai-agent   (from apps/backend)
 */
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');

const DB_REL = `.tmp/test-connect-ai-${process.pid}-${Date.now()}.db`;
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
const A = () => require('../../src/utils/connect-ai/agent');
const K = () => require('../../src/utils/connect-ai/knowledge');

// scripted provider: tests can force the model's answer; default = the built-in mock responder
let scripted = null;
function installProvider() {
  const { createMockProvider } = require('@webfudge/ai');
  const { mockRespond } = require('../../src/utils/ai/mock-responder');
  require('../../src/utils/ai').setProvider(createMockProvider({ respond: (req) => (scripted && req.jsonSchema?.properties?.answerable ? JSON.stringify(scripted) : mockRespond(req)) }));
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

const faq = (orgFn, question, answer) => orgFn('POST', '/connect-ai/sources', { kind: 'faq', title: question, answer });
const chunksOf = (orgId, sourceId) => q('api::ai.ai-memory-chunk').count({ where: { orgKey: orgId, sourceType: 'connect_kb', sourceId: String(sourceId) } });

async function chat(text, { key = ids.keyA, token } = {}) {
  if (!token) {
    const s = await raw('POST', '/connect-webchat/public/session', { text: true, headers: { Origin: ORIGIN }, body: { key, name: 'Asha Rao', phone: `+91 9${Math.floor(100000000 + Math.random() * 899999999)}`, consent: true } });
    assert.equal(s.status, 201, JSON.stringify(s.body));
    token = s.body.data.token;
  }
  if (text) await send(token, text);
  return { token, convId: Number(token.split('.')[0]), send: (t) => send(token, t) };
}
async function send(token, body) {
  const r = await raw('POST', '/connect-webchat/public/messages', { text: true, headers: { Origin: ORIGIN }, body: { token, body } });
  assert.equal(r.status, 201, JSON.stringify(r.body));
  await A().idle();
  return r;
}
const msgs = (convId) => q('api::connect.message').findMany({ where: { conversation: convId }, orderBy: { id: 'asc' } });
const conv = (convId) => q('api::connect.conversation').findOne({ where: { id: convId } });
const handlerOf = async (convId) => (await conv(convId)).metadata?.automation?.handler || null;
const resetSettings = (patch = {}) => A().saveSettings(ids.orgA, { enabled: true, mode: 'auto', threshold: 0.7, minRetrieval: 0.2, refuseTopics: [], neverQuotePrices: true, maxTurns: 6, hoursBehavior: 'always', businessName: 'Shop A', ...patch });

// ---- pure guardrail logic ---------------------------------------------------------------------
test('guardrails: decide, price check, refused topics', () => {
  const s = A().cleanSettings({ threshold: 0.7, maxTurns: 3 });
  const hits = [{ score: 0.6, text: 'The Pro plan costs Rs 1,999 per month.' }];
  const ok = { answerable: true, confidence: 0.9, answer: 'The Pro plan is Rs 1,999 per month.' };
  assert.equal(A().decide({ settings: s, hits, answer: ok }).action, 'answer');
  assert.equal(A().decide({ settings: s, hits, answer: { ...ok, confidence: 0.4 } }).reason, 'low_confidence');
  assert.equal(A().decide({ settings: s, hits, answer: { ...ok, answerable: false } }).reason, 'cannot_answer');
  assert.equal(A().decide({ settings: s, hits: [], answer: ok }).reason, 'no_knowledge');
  assert.equal(A().decide({ settings: s, hits: [{ score: 0.05, text: 'x' }], answer: ok }).reason, 'no_knowledge');
  assert.equal(A().decide({ settings: s, hits, answer: ok, turns: 3 }).reason, 'max_turns');
  assert.equal(A().decide({ settings: s, hits, answer: { ...ok, answer: 'It costs Rs 499 per month.' } }).reason, 'price_not_in_knowledge');
  assert.equal(A().decide({ settings: { ...s, neverQuotePrices: false }, hits, answer: { ...ok, answer: 'It costs Rs 499.' } }).action, 'answer');
  assert.deepEqual(A().unsupportedPrices('₹ 1,999 and $20', ['costs Rs 1,999']), ['20']);
  assert.equal(A().refusedTopic('Tell me about politics please', ['Politics', 'legal advice']), 'Politics');
  assert.equal(A().refusedTopic('hello', ['politics']), null);
  assert.equal(A().cleanSettings({ mode: 'weird', threshold: 5, maxTurns: -4 }).mode, 'suggest');
  assert.equal(A().cleanSettings({ threshold: 5 }).threshold, 0.99);
});

// ---- knowledge base ---------------------------------------------------------------------------
test('knowledge: FAQ CRUD indexes chunks, update re-indexes, delete removes the source and its chunks', async () => {
  const c = await faq(asA, 'What are your opening hours?', 'We are open Monday to Saturday, 9am to 7pm.');
  assert.equal(c.status, 201, JSON.stringify(c.body));
  const id = c.body.data.id;
  assert.equal(c.body.data.status, 'ready');
  assert.ok((await chunksOf(ids.orgA, id)) >= 1);
  const upd = await asA('PUT', `/connect-ai/sources/${id}`, { answer: 'We are open every day from 10am to 8pm.' });
  assert.equal(upd.status, 200);
  const hits = await K().retrieve(ids.orgA, 'opening hours', { k: 3 });
  assert.match(hits[0].text, /10am to 8pm/);
  assert.equal(hits[0].title, 'What are your opening hours?');
  assert.equal(hits.filter((h) => /9am/.test(h.text)).length, 0, 'old text gone after re-index');
  assert.equal((await asA('GET', '/connect-ai/sources')).body.data.length >= 1, true);
  const del = await asA('DELETE', `/connect-ai/sources/${id}`);
  assert.equal(del.status, 200);
  assert.equal(await chunksOf(ids.orgA, id), 0, 'chunks deleted with the source');
  assert.equal(await q('api::connect-ai.connect-ai-source').count({ where: { id } }), 0);
  assert.equal((await faq(asA, '', 'x')).status, 400);
});

test('knowledge: uploaded text/markdown/pdf with size cap', async () => {
  const md = await asA('POST', '/connect-ai/sources', { kind: 'file', fileName: 'delivery.md', content: '# Delivery\nWe deliver in 3 to 5 working days across India.' });
  assert.equal(md.status, 201, JSON.stringify(md.body));
  assert.match((await K().retrieve(ids.orgA, 'delivery days', { k: 2 }))[0].text, /3 to 5 working days/);
  // minimal uncompressed PDF
  const pdf = Buffer.from('%PDF-1.4\n1 0 obj<<>>stream\nBT /F1 12 Tf (Returns are accepted within 7 days of purchase.) Tj ET\nendstream\nendobj\n%%EOF');
  const f = await asA('POST', '/connect-ai/sources', { kind: 'file', fileName: 'returns.pdf', fileBase64: pdf.toString('base64') });
  assert.equal(f.status, 201, JSON.stringify(f.body));
  assert.match((await K().retrieve(ids.orgA, 'returns within days', { k: 2 }))[0].text, /Returns are accepted within 7 days/);
  assert.equal((await asA('POST', '/connect-ai/sources', { kind: 'file', fileName: 'x.exe', content: 'x' })).status, 415);
  const big = await asA('POST', '/connect-ai/sources', { kind: 'file', fileName: 'big.txt', content: 'a'.repeat(K().MAX_FILE_BYTES + 10) });
  assert.ok([413, 400].includes(big.status), `big file rejected (${big.status})`);
});

test('knowledge: URL ingestion is SSRF guarded, strips scripts, re-checks redirects', async () => {
  for (const url of ['http://127.0.0.1/admin', 'http://localhost:1337/api', 'http://10.0.0.5/x', 'http://169.254.169.254/latest/meta-data', 'http://[::1]/', 'file:///etc/passwd', 'http://user:pw@example.com/', 'http://svc.internal/x']) {
    const r = await asA('POST', '/connect-ai/sources', { kind: 'url', url });
    assert.equal(r.status, 422, `${url} -> ${r.status}`);
    assert.equal(r.body.error.details.code, 'URL_BLOCKED', url);
  }
  assert.equal(await q('api::connect-ai.connect-ai-source').count({ where: { kind: 'url', organization: ids.orgA } }), 0, 'blocked URLs are not stored');
  const publicLookup = async () => [{ address: '93.184.216.34' }];
  let calls = 0;
  const html = '<html><head><title>About us</title><script>alert("x")</script></head><body><h1>About</h1><p>We repair phones in 24 hours.</p><script>steal()</script><style>.a{}</style></body></html>';
  const fetchImpl = async () => { calls += 1; return new Response(html, { status: 200, headers: { 'content-type': 'text/html' } }); };
  const ok = await K().createSource(ids.orgA, { kind: 'url', url: 'https://example.com/about' }, { fetchImpl, lookup: publicLookup });
  assert.equal(ok.status, 'ready');
  assert.equal(calls, 1);
  const hit = (await K().retrieve(ids.orgA, 'repair phones 24 hours', { k: 1 }))[0];
  assert.match(hit.text, /repair phones/);
  assert.ok(!/alert|steal/.test(hit.text), 'scripts stripped');
  // redirect into the private network is blocked on the second hop
  const redirecting = async (u) => (String(u).includes('example.org') ? new Response(null, { status: 302, headers: { location: 'http://127.0.0.1/secret' } }) : new Response('secret', { status: 200, headers: { 'content-type': 'text/html' } }));
  await assert.rejects(() => K().createSource(ids.orgA, { kind: 'url', url: 'https://example.org/go' }, { fetchImpl: redirecting, lookup: publicLookup }), (e) => e.code === 'URL_BLOCKED');
});

test('knowledge: product catalogue source from Grow products', async () => {
  await create('api::crm-product.crm-product', { name: 'Screen guard', sku: 'SG-1', unitPrice: 299, kind: 'product', active: true, organization: ids.orgA });
  await create('api::crm-product.crm-product', { name: 'Hidden item', unitPrice: 5, kind: 'product', active: false, organization: ids.orgA });
  await create('api::crm-product.crm-product', { name: 'Other org widget', unitPrice: 5, kind: 'product', active: true, organization: ids.orgB });
  const r = await asA('POST', '/connect-ai/sources', { kind: 'products' });
  assert.equal(r.status, 201, JSON.stringify(r.body));
  const hits = await K().retrieve(ids.orgA, 'screen guard price', { k: 3 });
  assert.match(hits[0].text, /Screen guard.*299/);
  const all = (await K().retrieve(ids.orgA, 'Hidden item Other org widget', { k: 5 })).map((h) => h.text).join(' ');
  assert.ok(!/Hidden item/.test(all) && !/Other org widget/.test(all));
  assert.equal((await asA('POST', '/connect-ai/sources', { kind: 'products' })).status, 409);
});

test('knowledge: orgs are isolated (retrieve, list, edit, delete)', async () => {
  const mine = await faq(asB, 'Do you ship to Mars?', 'Yes, Mars delivery takes 9 months.');
  assert.equal(mine.status, 201);
  assert.equal((await K().retrieve(ids.orgA, 'Mars delivery', { k: 5 })).filter((h) => /Mars/.test(h.text)).length, 0, 'A cannot retrieve B knowledge');
  assert.equal((await asA('GET', '/connect-ai/sources')).body.data.some((s) => /Mars/.test(s.title)), false);
  assert.equal((await asA('DELETE', `/connect-ai/sources/${mine.body.data.id}`)).status, 404);
  assert.equal((await asA('PUT', `/connect-ai/sources/${mine.body.data.id}`, { answer: 'hacked' })).status, 404);
  assert.equal((await asA('POST', `/connect-ai/sources/${mine.body.data.id}/resync`)).status, 404);
  assert.equal(await chunksOf(ids.orgB, mine.body.data.id) >= 1, true, 'B chunks untouched');
  assert.equal((await raw('GET', '/connect-ai/sources')).status, 401);
});

// ---- plan gate --------------------------------------------------------------------------------
test('plan gating: connect.ai is a Business feature', async () => {
  const s = await asC('GET', '/connect-ai/status');
  assert.equal(s.body.data.planIncluded, false);
  const put = await asC('PUT', '/connect-ai/settings', { enabled: true });
  assert.equal(put.status, 402);
  assert.equal(put.body.error.details.code, 'PLAN_FEATURE_REQUIRED');
  assert.equal((await asC('POST', '/connect-ai/sources', { kind: 'faq', title: 'a', answer: 'b' })).status, 402);
  assert.equal((await asC('POST', '/connect-ai/test', { message: 'hi' })).status, 402);
  assert.equal((await asA('GET', '/connect-ai/status')).body.data.planIncluded, true);
  // even if somebody stored enabled settings for a Pro org, the agent stays off
  const row = await create('api::crm-org-setting.crm-org-setting', { key: 'connect_ai', value: { enabled: true, mode: 'auto' }, organization: ids.orgC });
  assert.ok(row.id);
  const ch = await create('api::connect.channel', { name: 'wc', type: 'webchat', provider: 'none', status: 'active', externalId: 'wk_c', organization: ids.orgC });
  const { matchOrCreateContact } = require('../../src/utils/connect-inbox');
  const { contact } = await matchOrCreateContact({ orgId: ids.orgC, channelType: 'webchat', externalContactId: 'v1', profileName: 'X', phone: '+919811111111' });
  const cv = await create('api::connect.conversation', { organization: ids.orgC, channel: ch.id, contact: contact.id, status: 'open' });
  const m = await create('api::connect.message', { organization: ids.orgC, conversation: cv.id, channel: ch.id, direction: 'inbound', type: 'text', body: 'opening hours?', status: 'delivered' });
  assert.deepEqual(await A().handleInbound(app, { orgId: ids.orgC, conversationId: cv.id, messageId: m.id }), { skipped: 'plan' });
});

test('settings: Admin/Owner can save, values are clamped; usage endpoint works', async () => {
  const r = await asA('PUT', '/connect-ai/settings', { enabled: true, mode: 'auto', threshold: 0.8, refuseTopics: 'politics, legal advice', maxTurns: 99999, businessName: 'Shop A' });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.deepEqual(r.body.data.refuseTopics, ['politics', 'legal advice']);
  assert.equal(r.body.data.maxTurns, 50);
  assert.equal((await asA('GET', '/connect-ai/settings')).body.data.threshold, 0.8);
  assert.equal((await asB('GET', '/connect-ai/settings')).body.data.enabled, false, 'settings are per org');
  const u = await asA('GET', '/connect-ai/usage');
  assert.equal(u.status, 200);
  assert.ok(u.body.data.allowance > 0, 'Business plan has AI credits');
});

// ---- the agent --------------------------------------------------------------------------------
test('answers an FAQ question from the knowledge base with sources (auto mode, web chat)', async () => {
  await resetSettings();
  await faq(asA, 'Do you offer free delivery?', 'Yes, we offer free delivery on orders above Rs 999 across India.');
  const c = await chat('Do you offer free delivery?');
  const rows = await msgs(c.convId);
  const reply = rows.find((m) => m.direction === 'outbound');
  assert.ok(reply, 'AI replied');
  assert.equal(reply.sender, 'ai');
  assert.match(reply.body, /free delivery/i);
  assert.equal(reply.aiMeta.sources[0].title, 'Do you offer free delivery?');
  assert.ok(reply.aiMeta.credits > 0, 'credits recorded on the message');
  assert.ok(reply.aiMeta.confidence >= 0.7);
  assert.ok(!reply.sentBy, 'not sent by a user');
  assert.equal(await handlerOf(c.convId), 'ai');
  assert.equal((await conv(c.convId)).status, 'open');
  // the visitor gets it through the web chat poll
  const poll = await raw('GET', `/connect-webchat/public/messages?token=${c.token}`, { headers: { Origin: ORIGIN } });
  assert.ok(poll.body.data.some((m) => m.direction === 'outbound' && /free delivery/i.test(m.body)));
  // metered as connect.agent
  const usage = await asA('GET', '/connect-ai/usage');
  assert.ok(usage.body.data.agent.calls >= 1 && usage.body.data.agent.credits > 0);
  // the inbox API serializes the AI sender
  const list = await asA('GET', `/conversations/${c.convId}/messages`);
  if (list.status === 200) assert.ok(JSON.stringify(list.body).includes('"sender":"ai"'));
});

test('Hinglish / Hindi questions are passed through to the model in the visitor language', async () => {
  await resetSettings();
  await faq(asA, 'Warranty kitni hai?', 'Har product par 1 saal ki warranty milti hai.');
  const c = await chat('Warranty kitni hai?');
  const reply = (await msgs(c.convId)).find((m) => m.direction === 'outbound');
  assert.match(reply.body, /warranty/i);
  const hi = await chat('आपकी डिलीवरी कितने दिन में होती है?');
  assert.ok((await msgs(hi.convId)).some((m) => m.sender === 'ai'), 'Hindi chat gets an AI message (answer or Hindi handoff)');
  const handoff = (await msgs(hi.convId)).find((m) => m.sender === 'ai');
  if (/[a-z]/i.test(handoff.body) === false) assert.match(handoff.body, /[ऀ-ॿ]/);
});

test('low confidence / unknown question hands off with a summary note, tells the visitor, then stops AI replies', async () => {
  await resetSettings();
  const c = await chat('Do you sell rocket engines for spacecraft?');
  let rows = await msgs(c.convId);
  const told = rows.filter((m) => m.direction === 'outbound');
  assert.equal(told.length, 1, 'one message to the visitor: the handoff text');
  assert.match(told[0].body, /team members? will reply/i);
  assert.equal(told[0].aiMeta.handoff, true);
  const cv = await conv(c.convId);
  assert.equal(cv.status, 'pending');
  assert.equal(cv.metadata.automation.handler, 'human');
  assert.ok(['no_knowledge', 'cannot_answer', 'low_confidence'].includes(cv.metadata.automation.handoff.reason), cv.metadata.automation.handoff.reason);
  const notes = await asA('GET', `/inbox/conversations/${c.convId}/notes`);
  assert.equal(notes.body.data.length, 1);
  assert.match(notes.body.data[0].body, /AI handoff summary/);
  assert.match(notes.body.data[0].body, /rocket engines/);
  assert.equal(notes.body.data[0].author, null);
  // AI stays silent until a human sets it back
  await c.send('Hello? Anyone there?');
  rows = await msgs(c.convId);
  assert.equal(rows.filter((m) => m.direction === 'outbound').length, 1, 'no further AI replies');
  const back = await asA('POST', `/connect-ai/conversations/${c.convId}/handler`, { handler: 'ai' });
  assert.equal(back.status, 200);
  assert.equal(back.body.data.handler, 'ai');
});

test('automation.handler convention: acts on empty/ai, never on flow/human', async () => {
  await resetSettings({ maxTurns: 50 });
  await faq(asA, 'Where are you located?', 'Our shop is at MG Road, Pune.');
  for (const handler of ['flow', 'human']) {
    const c = await chat('Where are you located?');
    // first message was answered (handler became ai); now another system owns the conversation
    await A().patchAutomation(ids.orgA, c.convId, { handler });
    const before = (await msgs(c.convId)).length;
    await c.send('Where are you located?');
    assert.equal((await msgs(c.convId)).length, before + 1, `${handler}: only the visitor message was added`);
    assert.equal(await handlerOf(c.convId), handler, 'handler unchanged');
  }
  const fresh = await chat('Where are you located?');
  assert.equal(await handlerOf(fresh.convId), 'ai', 'empty handler -> AI takes it');
  const before = (await msgs(fresh.convId)).length;
  await fresh.send('Where are you located?');
  assert.equal((await msgs(fresh.convId)).length, before + 2, 'handler ai -> keeps answering');
  // handoff sets human
  const r = await asA('POST', `/connect-ai/conversations/${fresh.convId}/handler`, { handler: 'human' });
  assert.equal(r.body.data.handler, 'human');
  assert.equal((await asA('POST', `/connect-ai/conversations/${fresh.convId}/handler`, { handler: 'robot' })).status, 400);
  assert.equal((await asB('POST', `/connect-ai/conversations/${fresh.convId}/handler`, { handler: 'ai' })).status, 404, 'cross-org');
});

test('suggest mode (default) drafts for agents and sends nothing', async () => {
  await resetSettings({ mode: 'suggest' });
  assert.equal(A().DEFAULTS.mode, 'suggest');
  await faq(asA, 'Can I pay by UPI?', 'Yes, we accept UPI, cards and cash on delivery.');
  const c = await chat('Can I pay by UPI?');
  const rows = await msgs(c.convId);
  assert.equal(rows.filter((m) => m.direction === 'outbound').length, 0, 'nothing sent');
  const d = await asA('GET', `/connect-ai/conversations/${c.convId}`);
  assert.equal(d.status, 200);
  assert.match(d.body.data.draft.text, /UPI/);
  assert.equal(d.body.data.draft.sources[0].title, 'Can I pay by UPI?');
  assert.equal((await asB('GET', `/connect-ai/conversations/${c.convId}`)).status, 404);
  // unknown question in suggest mode: handoff note + pending, but the visitor is not messaged
  const u = await chat('Can you build me a nuclear reactor?');
  assert.equal((await msgs(u.convId)).filter((m) => m.direction === 'outbound').length, 0);
  assert.equal((await conv(u.convId)).status, 'pending');
  assert.equal((await asA('GET', `/inbox/conversations/${u.convId}/notes`)).body.data.length, 1);
});

test('guardrails: refused topic, price not in knowledge, max turns', async () => {
  await resetSettings({ refuseTopics: ['politics'] });
  const p = await chat('What do you think about politics and elections?');
  assert.equal((await conv(p.convId)).metadata.automation.handoff.reason, 'refused_topic');

  await resetSettings();
  await faq(asA, 'What does the premium plan include?', 'The premium plan includes priority support and a 2 year warranty.');
  scripted = { answerable: true, confidence: 0.95, answer: 'The premium plan costs Rs 4,999 and includes priority support.', sourceIds: [], wantsBooking: false, lead: { name: '', phone: '', email: '', need: '' } };
  try {
    const c = await chat('What does the premium plan include?');
    assert.equal((await conv(c.convId)).metadata.automation.handoff.reason, 'price_not_in_knowledge');
    assert.ok(!(await msgs(c.convId)).some((m) => /4,999/.test(m.body || '')), 'invented price never reaches the visitor');
    // same answer is fine when the org allows prices
    await resetSettings({ neverQuotePrices: false });
    const c2 = await chat('What does the premium plan include?');
    assert.match((await msgs(c2.convId)).find((m) => m.sender === 'ai').body, /4,999/);
  } finally { scripted = null; }

  await resetSettings({ maxTurns: 1 });
  await faq(asA, 'Do you gift wrap?', 'Yes, gift wrapping is free.');
  const t = await chat('Do you gift wrap?');
  assert.equal((await msgs(t.convId)).filter((m) => m.sender === 'ai').length, 1);
  await t.send('Do you gift wrap?');
  assert.equal((await conv(t.convId)).metadata.automation.handoff.reason, 'max_turns');
});

test('business hours: outside_hours behaviour skips while the team is online', async () => {
  await faq(asA, 'Do you have parking?', 'Yes, free parking is available behind the shop.');
  const always = new Date().getUTCDay();
  await resetSettings({ hoursBehavior: 'outside_hours', hours: { enabled: true, timezone: 'UTC', days: [0, 1, 2, 3, 4, 5, 6], start: '00:00', end: '23:59' } });
  const online = await chat('Do you have parking?');
  assert.equal((await msgs(online.convId)).filter((m) => m.direction === 'outbound').length, 0, 'team online: AI quiet');
  assert.equal(await handlerOf(online.convId), null);
  await resetSettings({ hoursBehavior: 'outside_hours', hours: { enabled: true, timezone: 'UTC', days: [(always + 3) % 7], start: '00:00', end: '23:59' } });
  const off = await chat('Do you have parking?');
  assert.ok((await msgs(off.convId)).some((m) => m.sender === 'ai'), 'team offline: AI answers');
});

test('credits exhausted: hands off instead of failing silently', async () => {
  await resetSettings();
  await faq(asA, 'Do you repair laptops?', 'Yes, we repair laptops of every brand.');
  const ai = require('../../src/utils/ai');
  const st = await ai.creditStatus(app, ids.orgA);
  await create('api::ai.ai-usage', { organization: ids.orgA, orgKey: ids.orgA, period: st.period, feature: 'grow.test', app: 'crm', task: 'draft', tier: 'cheap', provider: 'mock', model: 'mock', credits: st.remaining + 1, status: 'ok' });
  const c = await chat('Do you repair laptops?');
  const cv = await conv(c.convId);
  assert.equal(cv.metadata.automation.handoff.reason, 'credits_exhausted');
  assert.equal(cv.status, 'pending');
  const note = (await asA('GET', `/inbox/conversations/${c.convId}/notes`)).body.data[0];
  assert.match(note.body, /AI handoff summary/);
  assert.match((await msgs(c.convId)).find((m) => m.direction === 'outbound').body, /reply/i, 'visitor still told a human will reply');
  const s = await asA('POST', '/connect-ai/test', { message: 'Do you repair laptops?' });
  assert.equal(s.body.data.wouldHandOff, true);
  assert.equal(s.body.data.reason, 'credits_exhausted');
  await app.db.query('api::ai.ai-usage').deleteMany({ where: { orgKey: ids.orgA, feature: 'grow.test' } });
});

test('lead capture writes the Grow lead; booking offers the rep link', async () => {
  await resetSettings({ offerBooking: true });
  await create('api::crm-cadence.crm-booking-page', { slug: 'asha-demo', enabled: true, title: 'Demo', organization: ids.orgA, user: ids.userA });
  await faq(asA, 'Do you do demos?', 'Yes, we offer a free 30 minute demo of the product.');
  scripted = { answerable: true, confidence: 0.93, answer: 'Yes, we offer a free 30 minute demo.', sourceIds: [], wantsBooking: true, lead: { name: 'Ravi Kumar', phone: '', email: 'ravi@example.com', need: 'A CRM for my shop' } };
  let c;
  try { c = await chat('Do you do demos? Book me one, ravi@example.com'); } finally { scripted = null; }
  const reply = (await msgs(c.convId)).find((m) => m.sender === 'ai');
  assert.ok(reply, 'answered');
  assert.match(reply.body, /\/book\/asha-demo/);
  const auto = (await conv(c.convId)).metadata.automation;
  assert.equal(auto.lead.email, 'ravi@example.com');
  assert.match(auto.lead.need, /CRM/);
  const leads = await q('api::lead-company.lead-company').findMany({ where: { organization: ids.orgA, email: 'ravi@example.com' } });
  assert.equal(leads.length, 1, 'Grow lead created through the existing G7 pipeline');
});

test('sandbox: shows answer, sources and whether it would hand off; sends nothing', async () => {
  await resetSettings();
  await faq(asA, 'What is your refund window?', 'Refunds are possible within 14 days of delivery.');
  const before = await q('api::connect.message').count({ where: { organization: ids.orgA } });
  const yes = await asA('POST', '/connect-ai/test', { message: 'What is your refund window?' });
  assert.equal(yes.status, 200, JSON.stringify(yes.body));
  assert.equal(yes.body.data.wouldHandOff, false);
  assert.match(yes.body.data.answer, /14 days/);
  assert.equal(yes.body.data.sources[0].title, 'What is your refund window?');
  const no = await asA('POST', '/connect-ai/test', { message: 'How do I launch a satellite?' });
  assert.equal(no.body.data.wouldHandOff, true);
  assert.equal(no.body.data.answer, null);
  assert.equal(await q('api::connect.message').count({ where: { organization: ids.orgA } }), before, 'sandbox created no messages');
  assert.equal((await asA('POST', '/connect-ai/test', {})).status, 400);
});
